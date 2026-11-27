const origin = 'https://www.youtube.com';
const recentLimit = 8;
const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const channelIdPattern = /^UC[A-Za-z0-9_-]{22}$/;

async function publicPage(path) {
  try {
    const signal = AbortSignal.timeout(6500);
    let url = new URL(path, origin);
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(url, {
        headers: { 'Accept-Language': 'en-US,en;q=0.9' },
        redirect: 'manual',
        signal,
      });
      if (response.ok) return await response.text();
      const location = response.headers.get('location');
      if (response.status < 300 || response.status >= 400 || !location) break;
      const next = new URL(location, url);
      if (next.origin !== origin || next.username || next.password) break;
      url = next;
    }
  } catch {
    // A later refresh can retry a temporarily unavailable public page.
  }
  return '';
}

function embeddedJson(html, name) {
  const prefix = 'var ' + name + ' = ';
  const start = html.indexOf(prefix);
  if (start === -1) return undefined;
  const end = html.indexOf(';</script>', start);
  if (end === -1) return undefined;
  try {
    return JSON.parse(html.slice(start + prefix.length, end));
  } catch {
    return undefined;
  }
}

function publicCount(text) {
  const match = String(text ?? '').match(/^([\d,.]+)\s*([KMB])?\b/i);
  if (!match) return undefined;
  const scale = { K: 1000, M: 1_000_000, B: 1_000_000_000 }[match[2]?.toUpperCase()] ?? 1;
  const count = Math.round(Number(match[1].replaceAll(',', '')) * scale);
  return Number.isSafeInteger(count) && count >= 0 ? count : undefined;
}

function xmlText(entry, field) {
  const value = entry.match(new RegExp('<' + field + '>([\\s\\S]*?)</' + field + '>'))?.[1];
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return value?.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code) => {
    if (code[0] !== '#') return entities[code] ?? entity;
    const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

function entriesFromFeed(xml, channelId) {
  const feedId = xmlText(xml, 'yt:channelId');
  if (!xml.includes('<feed') || !xml.includes('</feed>') || (feedId !== channelId && 'UC' + feedId !== channelId)) return undefined;
  const videos = new Map();
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = xmlText(entry, 'yt:videoId');
    const title = xmlText(entry, 'title');
    if (!videoIdPattern.test(id ?? '') || !title) continue;
    const published = xmlText(entry, 'published');
    videos.set(id, {
      id, title,
      publishedAt: Number.isFinite(Date.parse(published)) ? published : undefined,
      views: publicCount(entry.match(/<media:statistics\b[^>]*\bviews="(\d+)"/)?.[1]),
    });
  }
  return [...videos.values()]
    .sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0))
    .slice(0, recentLimit);
}

async function videoStats(video) {
  const html = await publicPage('/watch?v=' + video.id + '&hl=en&gl=US');
  const player = embeddedJson(html, 'ytInitialPlayerResponse');
  if (player?.videoDetails?.videoId !== video.id) return video;
  const details = player.videoDetails;
  const metadata = player.microformat?.playerMicroformatRenderer;
  return {
    ...video,
    views: publicCount(details.viewCount) ?? video.views,
    likes: publicCount(metadata?.likeCount),
    durationSeconds: publicCount(details.lengthSeconds),
  };
}

export async function readYouTubeChannel(channelUrl, {includeVideos=true} = {}) {
  const stamp = new Date().toISOString();
  const parts = new URL(channelUrl).pathname.split('/').filter(Boolean);
  const segments = /^(channel|c|user)$/.test(parts[0]) ? parts.slice(0, 2) : parts.slice(0, 1);
  if (!segments.length || (segments.length === 1 && !segments[0].startsWith('@'))) return { checked: stamp };
  const aboutPage = await publicPage('/' + segments.join('/') + '/about?hl=en&gl=US');
  const page = embeddedJson(aboutPage, 'ytInitialData');
  const metadata = page?.metadata?.channelMetadataRenderer;
  if (!metadata || !channelIdPattern.test(metadata.externalId ?? '')) return { checked: stamp };

  const view = findAboutPanel(page.onResponseReceivedEndpoints);
  const avatar = metadata.avatar?.thumbnails?.at(-1)?.url ?? '';
  const profile = {
    checked: stamp,
    title: metadata.title,
    description: metadata.description,
    channelId: metadata.externalId,
    country: view?.country,
    joinedAt: view?.joinedDateText?.content?.replace(/^Joined\s+/i, ''),
    avatar: avatar.startsWith('https://') ? avatar : '',
    followers: publicCount(view?.subscriberCountText),
    videoCount: publicCount(view?.videoCountText),
    totalViews: publicCount(view?.viewCountText),
  };

  if (!includeVideos) return profile;
  const feed = await publicPage('/feeds/videos.xml?channel_id=' + profile.channelId);
  const entries = entriesFromFeed(feed, profile.channelId);
  if (!entries) return profile;
  return { ...profile, recentVideos: await Promise.all(entries.map(videoStats)) };
}

function findAboutPanel(value) {
  if (!value || typeof value !== 'object') return undefined;
  if (value.aboutChannelViewModel) return value.aboutChannelViewModel;
  for (const item of Object.values(value)) {
    const found = findAboutPanel(item);
    if (found) return found;
  }
}
