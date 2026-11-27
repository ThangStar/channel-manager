import {readPublicPage} from './public-profile.mjs';

const origin = 'https://www.tiktok.com';
const recentLimit = 8;

function scriptData(html, id) {
  const script = html.match(new RegExp('<script\\b[^>]*\\bid="' + id + '"[^>]*>([\\s\\S]*?)</script>', 'i'));
  if (!script) return undefined;
  try {
    return JSON.parse(script[1]);
  } catch {
    return undefined;
  }
}

function count(value) {
  if (!/^\d+$/.test(String(value))) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : undefined;
}

const https = value => typeof value === 'string' && value.startsWith('https://') ? value : undefined;

async function readVideo(item, handle) {
  const url = origin + '/@' + handle + '/video/' + item.id;
  const html = await readPublicPage(url, 'TikTok');
  const state = scriptData(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
  const details = state?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
  const video = details?.id === item.id && !details.privateItem ? details : undefined;
  const stats = video?.statsV2 ?? video?.stats;
  const seconds = count(video?.createTime);
  return {
    id: item.id,
    url,
    title: (video?.desc || item.desc)?.trim().slice(0, 250) || 'Video TikTok',
    thumbnailUrl: https(item.coverUrl) ?? https(video?.video?.cover),
    publishedAt: seconds > 0 && seconds < 10_000_000_000 ? new Date(seconds * 1000).toISOString() : undefined,
    views: count(stats?.playCount) ?? count(item.playCount),
    likes: count(stats?.diggCount),
    comments: count(stats?.commentCount),
    durationSeconds: count(video?.video?.duration),
  };
}

export async function readTikTokChannel(channelUrl) {
  const checked = new Date().toISOString();
  const path = new URL(channelUrl).pathname.replace(/\/$/, '');
  const handle = path.match(/^\/@([\w.]+)$/)?.[1];
  if (!handle) return {checked};
  const embedPath = '/embed/@' + handle;
  const html = await readPublicPage(origin + embedPath, 'TikTok');
  const data = scriptData(html, '__FRONTITY_CONNECT_STATE__')?.source?.data?.[embedPath];
  const user = data?.userInfo;
  if (user?.uniqueId?.toLowerCase() !== handle.toLowerCase()) return {checked};

  const profile = {
    checked,
    title: user.nickname?.trim() || undefined,
    description: user.signature,
    avatar: https(user.avatarThumbUrl),
    followers: count(user.followerCount),
    likes: count(user.heartCount),
    videoCount: count(user.videoCount),
  };
  if (user.privateAccount || !Array.isArray(data.videoList)) return profile;

  const unique = new Map();
  for (const item of data.videoList) {
    if (!/^\d{10,25}$/.test(item.id ?? '') || item.privateItem) continue;
    if (item.authorUniqueId?.toLowerCase() !== handle.toLowerCase()) continue;
    unique.set(item.id, item);
    if (unique.size === recentLimit) break;
  }
  const items = [...unique.values()];
  const videos = [];
  for (let offset = 0; offset < items.length; offset += 4) {
    videos.push(...await Promise.all(items.slice(offset, offset + 4).map(item => readVideo(item, handle))));
  }
  return { ...profile, recentVideos: videos.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')) };
}
