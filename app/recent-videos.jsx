const count = value => value == null ? '—' : value.toLocaleString('vi-VN');

function duration(seconds) {
  if (!seconds) return null;
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  if (minutes < 60) return minutes + ':' + remainder;
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + remainder;
}

export default function RecentVideos({ channel, loading, error }) {
  const { platform, profile } = channel;
  const videos = profile?.recentVideos;
  const hasVideos = Boolean(videos?.length);

  return (
    <section>
      <div className="heading">
        <h2>Video {platform} gần đây</h2>
        {profile?.videosChecked && (
          <small>Cập nhật {new Date(profile.videosChecked).toLocaleString('vi-VN')}</small>
        )}
      </div>
      {loading && <p role="status">Đang lấy số liệu {platform}…</p>}
      {error && <p role="alert">Lỗi tải dữ liệu {platform}. {error}</p>}
      {!loading && !error && profile?.videosAccessRequired && (
        <p>Video của Trang cần quyền đọc qua Meta. <a href={channel.url} target="_blank" rel="noreferrer">Mở Trang trên Facebook</a></p>
      )}
      {!loading && !error && profile?.videosUnavailable && !profile.videosAccessRequired && (
        <p>{hasVideos ? platform + ' tạm thời không trả dữ liệu mới. Đang hiển thị lần cập nhật gần nhất.' : platform + ' chưa trả danh sách video. Bạn có thể thử lại bằng nút Lấy lại số liệu.'}</p>
      )}
      {!loading && !error && !profile?.videosUnavailable && !hasVideos && (
        <p>{videos ? 'Kênh chưa có video công khai trong danh sách gần đây.' : 'Chưa đồng bộ danh sách video.'}</p>
      )}
      {hasVideos && (
        <ol className="recent-videos">
          {videos.map(video => {
            const url = video.url ?? (platform === 'YouTube' ? 'https://www.youtube.com/watch?v=' + video.id : channel.url);
            const thumbnail = video.thumbnailUrl ?? (platform === 'YouTube' ? 'https://i.ytimg.com/vi/' + video.id + '/mqdefault.jpg' : null);
            const length = duration(video.durationSeconds);
            return (
              <li key={video.id} className="recent-video">
                <a className="recent-thumb" href={url} target="_blank" rel="noreferrer" aria-label={'Xem ' + video.title + ' trên ' + platform}>
                  {thumbnail && <img src={thumbnail} alt="" width="160" height="90" loading="lazy" />}
                  {length && <span>{length}</span>}
                </a>
                <div>
                  <a href={url} target="_blank" rel="noreferrer">{video.title}</a>
                  {video.publishedAt && <time dateTime={video.publishedAt}>{new Date(video.publishedAt).toLocaleDateString('vi-VN')}</time>}
                  <dl className="video-counts">
                    <div><dt>Lượt xem</dt><dd>{count(video.views)}</dd></div>
                    <div><dt>Lượt thích</dt><dd>{count(video.likes)}</dd></div>
                    {video.comments != null && <div><dt>Bình luận</dt><dd>{count(video.comments)}</dd></div>}
                  </dl>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
