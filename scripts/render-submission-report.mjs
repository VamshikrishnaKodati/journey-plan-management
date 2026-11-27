import {chromium} from '@playwright/test';
import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {existsSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const build=spawnSync('python',['scripts/build-submission-report.py'],{stdio:'inherit'});
if(build.status!==0) process.exit(build.status ?? 1);
const executable=process.env.CHROMIUM_EXECUTABLE_PATH || join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1254/chrome-win64/chrome.exe');
const browser=await chromium.launch(existsSync(executable) ? {executablePath:executable} : {});
try {
 const page=await browser.newPage({viewport:{width:1000,height:1300}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(resolve('docs/submission/Journey-Plan-Test-Submission.html')).href);
 await page.evaluate(()=>document.fonts.ready);
 const images=await page.locator('img').evaluateAll(nodes=>nodes.map(node=>({complete:node.complete,width:node.naturalWidth})));
 if(images.some(image=>!image.complete || !image.width)) throw new Error('A report screenshot failed to load');
 if(errors.length)throw new Error(errors.join('\n'));
 await page.emulateMedia({media:'print'});
 await page.pdf({path:'docs/submission/Journey-Plan-Test-Submission.pdf',format:'A4',preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,headerTemplate:'<div></div>',footerTemplate:'<div style="font-size:8px;color:#66758a;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>Journey Plan Management · QA submission · 27 Nov 2026</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',tagged:true,outline:true});
 writeFileSync('docs/submission/render-validation.json',JSON.stringify({loadedImages:images.length,embeddedSvgImages:await page.locator('svg image').count(),pageErrors:errors,pdf:'Journey-Plan-Test-Submission.pdf'},null,2)+'\n');
 console.log('PDF generated: docs/submission/Journey-Plan-Test-Submission.pdf');
} finally {await browser.close();}
