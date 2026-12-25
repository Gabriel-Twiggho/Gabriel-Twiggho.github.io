// Only the laptop listener can read the presentation. The phone listener is separate.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const mime = {html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8',
    css:'text/css', jpg:'image/jpeg', png:'image/png', mp4:'video/mp4', woff2:'font/woff2'};
function stage(req, res) {
    const end = status => { res.writeHead(status); res.end(); };
    if (!['GET','HEAD'].includes(req.method)) return end(405);
    let file = req.url.split('?')[0];
    if (file === '/' || file === '/x2-ultra-presentation') {
        res.writeHead(302, {Location:'/x2-ultra-presentation/'}); return res.end();
    }
    if (file === '/x2-ultra-presentation/') file += 'index.html';
    if (!/^\/(?:x2-ultra-presentation\/(?:media\/)?[\w-]+\.(?:css|html|js|jpg|png|mp4)|Pictures\/x2\/(?:film\/(?:speed|drives|roll)\.mp4|gains\.mp4|episode-chart\.png)|go2-sar-presentation\/lib\/fonts\/[\w-]+\.(?:woff2|css)|favicon\.png)$/.test(file)) return end(404);
    const src = path.join(root,file);
    fs.stat(src, (err, stat) => {
        if (err || !stat.isFile()) return end(404);
        const headers = {'Content-Type':mime[path.extname(src).slice(1)], 'Cache-Control':'no-cache',
            'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'};
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
        const start = range ? Number(range[1]) : 0;
        const endByte = range?.[2] ? Math.min(stat.size-1,Number(range[2])) : stat.size-1;
        if (start > endByte) {res.setHeader('Content-Range','bytes */'+stat.size);return end(416);}
        if (range) headers['Content-Range'] = 'bytes '+start+'-'+endByte+'/'+stat.size;
        headers['Content-Length'] = endByte-start+1;
        res.writeHead(range ? 206 : 200, headers);
        if (req.method === 'HEAD') return res.end();
        const stream = fs.createReadStream(src,{start,end:endByte});
        res.on('close',()=>stream.destroy());
        stream.on('error',()=>res.destroy()).pipe(res);
    });
}
module.exports = stage;
