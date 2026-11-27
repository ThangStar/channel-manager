const base='/api/channels',one=base+'/{id}',reps=one+'/reports',report={date:'2026-11-27',views:1200,subscribers:8500,videos:[{title:'Một ngày ở phố cổ',views:325}]}
export const routes=[
 ['GET',base,'Danh sách kênh','Trả về channels, reports và storage.'],
 ['POST',base,'Tạo kênh','Chỉ cần URL hồ sơ YouTube, TikTok hoặc Facebook. Kênh Studio tự nhận diện nền tảng. Với YouTube, hệ thống lấy và lưu tên công khai của kênh. Có thể gửi name nếu muốn đặt tên riêng. Trả về id, name, platform và profile.',{url:'https://www.youtube.com/@tenkenh'}],
 ['GET',one,'Chi tiết kênh','Trả về channel cùng reports của kênh. Hồ sơ có recentVideos khi nguồn trả về danh sách video.'],
 ['PATCH',one,'Sửa kênh','Gửi name, url hoặc platform. Khi đổi nền tảng, gửi cả URL khớp với nền tảng mới. Trả về id, platform và profile.',{name:'Tên kênh mới',platform:'TikTok',url:'https://www.tiktok.com/@tenkenh'}],
 ['DELETE',one,'Xóa kênh','Xóa cả hồ sơ, báo cáo và lịch sử máy chủ của kênh. Trả về {"ok":true}.'],
 ['GET',one+'/logs','Đọc lịch sử máy chủ','Trả về logs và nextCursor, mỗi trang tối đa 50 mục mới nhất. Gửi nextCursor trong tham số before để đọc tiếp.'],
 ['POST',one+'/logs','Ghi log từ máy chủ','Điền ID kênh vào URL. JSON gồm content và type (success, warning hoặc error). Bản local chỉ cần Content-Type: application/json. Kênh Studio tự ghi ngày theo giờ Việt Nam.',{content:'Đã đồng bộ báo cáo hằng ngày.',type:'success'}],
 ['POST',one+'/sync','Đồng bộ hồ sơ','Đọc lại URL, cập nhật tên tự động và trả về profile. Đồng bộ tối đa 8 video YouTube hoặc TikTok, hoặc video của Trang Facebook có quyền đọc qua Meta. Các chỉ số xuất hiện khi nguồn cung cấp.'],
 ['GET',reps,'Lịch sử báo cáo','Trả về reports theo ngày tăng dần.'],
 ['PUT',reps,'Tạo hoặc cập nhật báo cáo','Cùng kênh và ngày sẽ thay thế toàn bộ báo cáo. Trả về {"ok":true}.',report],
 ['GET',reps+'/{date}','Đọc báo cáo theo ngày','Trả về một báo cáo. date có định dạng YYYY-MM-DD.'],
 ['DELETE',reps+'/{date}','Xóa báo cáo theo ngày','Xóa một ngày của kênh. Trả về {"ok":true}.']
]
const cnt={type:'integer',minimum:0},channelFields={platform:{type:'string',enum:['YouTube','TikTok','Facebook'],description:'Phải khớp với nền tảng của URL.'},name:{type:'string',minLength:1},url:{type:'string',format:'uri'}}
const reportSchema={type:'object',required:['date','views','videos'],anyOf:[{required:['subscribers']},{required:['followers']}],properties:{date:{type:'string',format:'date'},views:cnt,subscribers:cnt,followers:cnt,videos:{type:'array',items:{type:'object',required:['title','views'],properties:{title:{type:'string'},views:cnt}}}}}
const logSchema={type:'object',required:['content','type'],properties:{content:{type:'string',minLength:1,maxLength:10000},type:{type:'string',enum:['success','warning','error']}}}
export function spec(origin){
 const paths={}
 const local=['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname)
 for(const [method,path,summary,description,example] of routes){const params=Array.from(path.matchAll(/\{(\w+)\}/g),m=>({name:m[1],in:'path',required:true,schema:{type:'string',...(m[1]==='date'?{format:'date'}:{})}}))
 const op={summary,description,parameters:params,responses:{200:{description},400:{description:'Sai dữ liệu'},404:{description:'Không tìm thấy'},409:{description:'URL đã tồn tại'}}}
 if(method==='POST'&&path===base)op.responses[422]={description:'Chưa lấy được tên kênh từ YouTube'}
 if(path.endsWith('/logs')){
  if(local)op.security=[]
  delete op.responses[409]
  if(method==='GET')params.push({name:'before',in:'query',required:false,schema:{type:'string'},description:'Giá trị nextCursor của trang trước.'})
  else{
   delete op.responses[200]
   op.responses[201]={description:'Đã lưu log mới'}
  }
 }
 if(example)op.requestBody={required:true,content:{'application/json':{schema:path.endsWith('/logs')?logSchema:method==='PUT'?reportSchema:{type:'object',properties:channelFields,...(method==='POST'?{required:['url']}:{minProperties:1})},example}}}
 ;(paths[path]??={})[method.toLowerCase()]=op
 }
 return {openapi:'3.1.0',info:{title:'Kênh Studio',version:'1.1',description:'YouTube dùng subscribers. Facebook và TikTok dùng followers. views là lượt xem trong ngày.'},servers:[{url:origin}],security:[{SiteToken:[]}],components:{securitySchemes:{SiteToken:{type:'apiKey',in:'header',name:'OAI-Sites-Authorization',description:'Bearer <token>'}}},paths}
}
