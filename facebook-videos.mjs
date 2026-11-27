const origin = 'https://graph.facebook.com/v27.0/';
const recentLimit = 8;
const fields = 'id,message,created_time,permalink_url,attachments{media_type,type,media,title,target},reactions.type(LIKE).limit(0).summary(true),comments.limit(0).summary(true)';
async function graph(path, params, accessToken) {
  try {
    const url = new URL(path, origin);
    url.search = new URLSearchParams(params);
    const response = await fetch(url.href, {
      headers: {Authorization: 'Bearer ' + accessToken},
      redirect: 'manual',
      signal: AbortSignal.timeout(6500),
    });
    if (response.ok) return await response.json();
  } catch {}
}

function facebookUrl(value) {
  try {
    return typeof value === 'string' && new URL(value).protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
}

function postedVideos(posts) {
  return posts.flatMap(post => {
    const attachments = post.attachments?.data;
    if (!Array.isArray(attachments)) return [];
    return attachments.filter(item => item.media_type === 'video' || ['video', 'video_autoplay'].includes(item.type)).map(item => {
      const videoId = /^\d+$/.test(item.target?.id ?? '') ? item.target.id : undefined;
      const url = facebookUrl(post.permalink_url) ?? (videoId && 'https://www.facebook.com/watch/?v=' + videoId);
      return {
        id: videoId ?? post.id,
        videoId,
        url,
        title: (item.title || post.message)?.trim().slice(0, 250) || 'Video Facebook',
        thumbnailUrl: facebookUrl(item.media?.image?.src),
        publishedAt: post.created_time,
        likes: post.reactions?.summary?.total_count,
        comments: post.comments?.summary?.total_count,
      };
    });
  }).filter(video => video.id && video.url);
}

export async function readFacebookVideos(channel, profile, accessToken) {
  if (!accessToken) return undefined;
  const url = new URL(channel.url);
  const pageId = profile.channelId ?? url.searchParams.get('id');
  if (!/^\d+$/.test(pageId ?? '')) return undefined;

  const videos = new Map();
  let after;
  for (let page = 0; page < 3; page++) {
    const posts = await graph(pageId + '/published_posts', {fields, limit: '25', ...(after && {after})}, accessToken);
    if (!Array.isArray(posts?.data)) {
      if (!videos.size) return undefined;
      break;
    }
    for (const video of postedVideos(posts.data)) {
      videos.set(video.id, video);
      if (videos.size === recentLimit) break;
    }
    after = posts.paging?.next && posts.paging.cursors?.after;
    if (videos.size === recentLimit || !after) break;
  }

  const items = [...videos.values()].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  const result = [];
  for (let offset = 0; offset < items.length; offset += 4) {
    result.push(...await Promise.all(items.slice(offset, offset + 4).map(async ({videoId, ...video}) => {
      const insights = videoId && await graph(videoId + '/video_insights', {metric: 'total_video_views', period: 'lifetime'}, accessToken);
      const views = insights?.data?.find(item => item.name === 'total_video_views')?.values?.at(-1)?.value;
      return {...video, views: Number.isSafeInteger(views) ? views : undefined};
    })));
  }
  return result;
}
