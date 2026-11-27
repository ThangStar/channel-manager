const platformsByHost=new Map([
  ['youtube.com','YouTube'],
  ['tiktok.com','TikTok'],
  ['vm.tiktok.com','TikTok'],
  ['vt.tiktok.com','TikTok'],
  ['facebook.com','Facebook'],
]);

export const platformForHost=host=>platformsByHost.get(host.replace(/^(www\.|m\.)/,''));
