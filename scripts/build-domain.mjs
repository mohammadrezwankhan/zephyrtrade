// Dedicated static publication. The collection export remains a separate output.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runtimeSecurity, runtimeHeaderBlock} from './runtime-security.mjs';
import {extractStaticPageText} from './html-document.mjs';
import {addEngineeringHeroFramePolicy, insertEngineeringHeroSection, prepareEngineeringHero} from './engineering-hero.mjs';
/** @typedef {{question:string, answer:string}} FAQ */
/** @typedef {{canonical:string, summary:string, updated:string, publicSource:string, features:string[], steps:string[], limitations:string[], faqs:FAQ[]}} AppConfig */
/** @typedef {{canonical:string, project:string, title:string, description:string, engineeringHero?:boolean, engineeringHeroSite?:string}} SiteConfig */
/** @param {unknown} value @returns {value is Record<string,unknown>} */
function isRecord(value) {
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
/** @param {unknown} value @returns {value is string[]} */
function isStringArray(value) {
 return Array.isArray(value)&&value.every(item=>typeof item==='string');
}
/** @param {unknown} value @returns {value is AppConfig} */
function isAppConfig(value) {
 return isRecord(value)&&['canonical','summary','updated','publicSource'].every(key=>typeof value[key]==='string')&&
  isStringArray(value.features)&&isStringArray(value.steps)&&isStringArray(value.limitations)&&
  Array.isArray(value.faqs)&&value.faqs.every(item=>isRecord(item)&&typeof item.question==='string'&&typeof item.answer==='string');
}
/** @param {unknown} value @returns {value is SiteConfig} */
function isSiteConfig(value) {
 return isRecord(value)&&['canonical','project','title','description'].every(key=>typeof value[key]==='string')&&
  (value.engineeringHero===undefined||typeof value.engineeringHero==='boolean')&&
  (value.engineeringHeroSite===undefined||typeof value.engineeringHeroSite==='string');
}
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
/** @type {unknown} */
const config=JSON.parse(fs.readFileSync(path.join(root,'cloudflare.json'),'utf8'));
/** @type {unknown} */
const site=JSON.parse(fs.readFileSync(path.join(root,'cloudflare-domain.json'),'utf8'));
if(!isAppConfig(config))throw Error('Invalid app configuration');
if(!isSiteConfig(site))throw Error('Invalid domain configuration');
const origin=new URL(site.canonical).origin;
if(site.canonical!==origin+'/'||!site.canonical.startsWith('https://'))throw Error('Expected an HTTPS apex canonical');
if(!/^[a-z0-9-]+$/.test(site.project))throw Error('Invalid Pages project');
const outputRootOverride=process.env.CLOUDFLARE_OUTPUT_ROOT;
const outputRoot=outputRootOverride===undefined?path.join(root,'.cloudflare'):path.resolve(root,outputRootOverride);
const freshOutput=outputRootOverride!==undefined;
const outputRelative=path.relative(path.join(root,'.cloudflare'),outputRoot);
if(outputRelative==='..'||outputRelative.startsWith('..'+path.sep)||path.isAbsolute(outputRelative))throw Error('CLOUDFLARE_OUTPUT_ROOT must stay beneath .cloudflare');
const out=path.join(outputRoot,'site'),appOut=path.join(outputRoot,'app');
if(!path.relative(root,out).startsWith('.cloudflare'+path.sep))throw Error('Unsafe output');
for(const dir of [path.dirname(outputRoot),outputRoot,out])if(fs.existsSync(dir)&&fs.lstatSync(dir).isSymbolicLink())throw Error('Symlink output');
if(freshOutput&&fs.existsSync(outputRoot))throw Error('CLOUDFLARE_OUTPUT_ROOT must be a fresh, nonexistent directory');
execFileSync(process.execPath,['scripts/build-cloudflare.mjs'],{cwd:root,stdio:'inherit',windowsHide:true});
if(freshOutput){if(fs.existsSync(out))throw Error('Fresh site output already exists');}
else fs.rmSync(out,{recursive:true,force:true});
fs.cpSync(appOut,out,{recursive:true});
const engineeringHero=prepareEngineeringHero({
 enabled:site.engineeringHero===true,
 sourceRoot:path.join(root,'assets','engineering-hero','v1'),
 siteOutput:out,
 siteId:site.engineeringHeroSite??''
});
/** @param {unknown} value */
const esc=value=>String(value).replace(/[&<>"']/g,c=>{
 switch(c){
  case '&':return '&amp;';
  case '<':return '&lt;';
  case '>':return '&gt;';
  case '"':return '&quot;';
  case "'":return '&#39;';
  default:throw Error('Unexpected HTML escape character');
 }
});
/** @param {unknown} value */
const json=value=>{
 const encoded=JSON.stringify(value);
 if(encoded===undefined)throw Error('Structured data must be JSON serializable');
 return encoded.replace(/</g,'\\u003c');
};
/** @param {string | NodeJS.ArrayBufferView} v */
const sha=v=>createHash('sha256').update(v).digest('hex');
/** @param {string} file @param {string} content */
const write=(file,content)=>{fs.mkdirSync(path.dirname(path.join(out,file)),{recursive:true});fs.writeFileSync(path.join(out,file),content);};
const maintainerUrl='https://mrkhan.co.technology/';
const maintainerId=maintainerUrl+'#person';
const indexNowKey='242a5dcf79d9b1321ecc7abbcc603171';
/** @type {unknown} */
const facts=JSON.parse(fs.readFileSync(path.join(out,'app.json'),'utf8'));
if(!isRecord(facts)||typeof facts.sourceRevision!=='string')throw Error('Invalid app facts');
let runtime=fs.readFileSync(path.join(out,'run/index.html'),'utf8');
if(runtime.split(config.canonical).length-1!==1)throw Error('Runtime canonical anchor changed');
runtime=runtime.replace(config.canonical,origin+'/run/');
write('run/index.html',runtime);
fs.writeFileSync(path.join(outputRoot,'runtime-security-headers.json'),JSON.stringify(runtimeSecurity(runtime),null,2)+'\n');
const runtimeSha256=sha(runtime);
facts.url=site.canonical;facts.applicationUrl=origin+'/run/';facts.runtimeSha256=runtimeSha256;
facts.methodologyUrl=origin+'/methodology/';facts.authorUrl=maintainerUrl;
facts.dataset={status:'synthetic historical demonstration',retainedHourlyObservations:3888,strategies:9,siteCapacityMW:30,start:'2024-07-20',end:'2024-12-31',timezone:'UTC',absentHoursWithinTestSpan:53};
write('app.json',JSON.stringify(facts,null,2)+'\n');
const author={'@type':'Person','@id':maintainerId,name:'Mohammad Rezwan Khan',url:maintainerUrl,sameAs:['https://github.com/mohammadrezwankhan']};
const nav=`<header class="masthead"><a class="wordmark" href="/">Z<span>↗</span> ZephyrTrade</a><nav aria-label="Main"><a href="/run/">Open app</a><a href="/methodology/">Methodology</a><a href="/about/">About</a></nav></header>`;
const footer=`<footer><a class="wordmark" href="/">ZephyrTrade</a><p>Wind-market research, with its assumptions in view.</p><a href="https://mklab.co.technology/">Explore MKLab apps →</a></footer>`;
/** @param {string} url @param {string} title @param {string} description @param {string} content @param {Record<string,unknown>[]} [extra] */
const page=(url,title,description,content,extra=[])=>{
 const graph=[{'@type':'WebSite','@id':origin+'/#website',name:'ZephyrTrade',url:site.canonical,publisher:author,inLanguage:'en'},author,{'@type':'WebPage','@id':url+'#page',name:title,url,description,inLanguage:'en',dateModified:config.updated,isPartOf:{'@id':origin+'/#website'},author},...extra];
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="index,follow,max-image-preview:large"><meta name="author" content="Mohammad Rezwan Khan"><meta name="theme-color" content="#100b18"><link rel="canonical" href="${url}"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/domain.css"><meta property="og:type" content="website"><meta property="og:site_name" content="ZephyrTrade"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${origin}/social-preview.png"><meta property="og:image:alt" content="ZephyrTrade wind-market research application"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${origin}/social-preview.png"><script type="application/ld+json">${json({'@context':'https://schema.org','@graph':graph})}</script></head><body><a class="skip" href="#main">Skip to content</a>${nav}<main id="main">${content}</main>${footer}</body></html>`;
};
/** @param {string[]} items */
const list=items=>items.map(item=>`<li>${esc(item)}</li>`).join('');
const homeLead='ZephyrTrade is a local research application for synthetic wind, weather, and price data, built for wind market backtesting. Its browser demo supports scenario calculations and strategy comparisons; an optional local Python service adds a separate SciPy cross-check.';
const home=`<section class="app-hero"><div><p class="eyebrow">WIND / ENERGY / RESEARCH</p><h1>ZephyrTrade | Wind Market Backtesting &amp; Research</h1><p class="lead">${esc(homeLead)}</p><div class="actions"><a class="button primary" href="/run/">Open ZephyrTrade ↗</a><a href="/methodology/">Read the method</a></div><p class="micro">Free browser app · No sign-in · Synthetic historical data</p></div><figure class="app-preview"><img src="/preview.png" alt="ZephyrTrade’s actual strategy comparison interface" width="1440" height="1000" fetchpriority="high"><figcaption>Actual browser interface. The observations are synthetic.</figcaption></figure></section><section class="content-grid"><div><p class="eyebrow">EXPLORE</p><h2>From observations to hypothetical offers</h2><ul class="feature-list">${list(config.features)}</ul></div><div id="how-to-use"><p class="eyebrow">START HERE</p><h2>Try it in three steps</h2><ol class="steps">${list(config.steps)}</ol></div></section><section class="boundary"><div><p class="eyebrow">DATA &amp; ASSUMPTIONS</p><h2>A transparent research snapshot</h2></div><div><p>The bundled example has <strong>3,888 retained hourly observations</strong>, <strong>nine strategies</strong> and one <strong>30 MW synthetic site</strong>. It spans 20 July–31 December 2024 UTC with 53 absent hours. These are historical synthetic examples, not current market observations.</p><ul>${list(config.limitations)}</ul><p><a href="/methodology/">Read the data exclusions and numerical method →</a></p></div></section><section class="faq"><p class="eyebrow">COMMON QUESTIONS</p><h2>Before you explore</h2>${config.faqs.map(f=>`<details><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}<details><summary>Where are my saved scenarios stored?</summary><p>Scenarios stay in this browser’s local storage. Export JSON backups. Saves on MKLab or another domain do not automatically transfer to this address.</p></details><details><summary>Does this place trades or make investment recommendations?</summary><p>No. It calculates hypothetical offers from synthetic examples and your assumptions. There are no orders, broker connections or accounts.</p></details></section><section class="faq"><p class="eyebrow">INSIDE ZEPHYRTRADE</p><h2>Nine bidding strategies, compared on one synthetic snapshot</h2><p>ZephyrTrade compares nine sample strategies for turning wind, weather and price observations into hypothetical energy offers. One is a baseline: 24-hour persistence, which carries yesterday's pattern forward. Six forecast first and then optimise the offer: linear OLS, polynomial OLS, polynomial ridge, polynomial lasso, locally weighted linear regression and clustered ridge. Two learn the offer directly: direct continuous and direct bid brackets. A perfect-foresight calculation, which knows actual production, is shown only as an analytical benchmark; it is not an operational forecast or a deployable strategy. The Model arena compares the nine side by side, the Data explorer makes the retained observations inspectable with filters, charts and CSV export, and the Strategy lab recalculates a hypothetical offer from assumptions you edit, using a weighted-quantile method, with named scenarios saved in your browser's local storage and exportable as JSON.</p><p>The bundled snapshot contains 3,888 retained hourly observations for one 30 MW synthetic site, spanning 20 July to 31 December 2024 UTC, with 53 absent hours. The original pipeline removed 319 negative-price hours across its full generated source period, so the snapshot is not an unfiltered calendar backtest, and synthetic capture percentages do not establish live trading performance. There are no real orders, brokers, accounts or trading connections, and nothing here is an investment recommendation. The <a href="/methodology/">methodology page</a> documents data provenance, the offer calculation and the limitations in full, including what is not validated: forecast issuance, gate-closure availability, current market rules, transaction costs and real settlement data. The <a href="/about/">about page</a> describes the project, and the <a href="/run/">browser app</a> runs the comparisons locally with no sign-in.</p></section><section class="release"><h2>Open methods and source</h2><p>Maintained by <a href="${maintainerUrl}">Mohammad Rezwan Khan</a>. Updated <time datetime="${config.updated}">${config.updated}</time>.</p><p><a href="${config.publicSource}">Public source and verification</a> · <a href="/app.json">App facts</a> · <a href="/llms.txt">Plain-text guide</a> · <a href="/NOTICES.txt">Notices</a></p><p class="micro">Source revision ${facts.sourceRevision.slice(0,12)} · Browser runtime SHA-256 ${runtimeSha256.slice(0,16)}</p></section>`;
const application={'@type':'SoftwareApplication','@id':origin+'/#app',name:'ZephyrTrade',url:site.canonical,description:site.description,applicationCategory:'EducationalApplication',operatingSystem:'Web browser',isAccessibleForFree:true,author,featureList:config.features,softwareHelp:{'@id':origin+'/methodology/#page'},sameAs:[config.publicSource]};
const homepageJsonLd={'@context':'https://schema.org','@type':'SoftwareApplication',name:'ZephyrTrade',alternateName:'ZephyrTrade Champion',url:'https://mktrade.co.business/',description:'ZephyrTrade is a free browser research app for wind market backtesting: compare nine wind-market bidding strategies on 3,888 hours of synthetic data. Synthetic data only — no live trading, no live prices, no investment recommendations.',author:{'@type':'Person',name:'Mohammad Rezwan Khan',url:'https://mrkhan.co.technology/'},applicationCategory:'BusinessApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},sameAs:['https://github.com/mohammadrezwankhan/zephyrtrade','https://mrkhan.co.technology/']};
const googleVerification='xZhKdS0U-QfuZ7T0-Rz75ERIZu732Mh0sa85UiwUcgs';
const verificationTag=`<meta name="google-site-verification" content="${googleVerification}">`;
const overviewHome=insertEngineeringHeroSection(home,engineeringHero.section);
const homeHtml=page(site.canonical,site.title,site.description,overviewHome,[application]).replace('<head>',`<head>${verificationTag}${engineeringHero.headMarkup}`).replace('</head>',`<script type="application/ld+json">${json(homepageJsonLd)}</script></head>`);
if(homeHtml.split(verificationTag).length-1!==1)throw Error('Google site verification tag insertion failed');
write('index.html',homeHtml);
const methodology=`<article class="document"><p class="eyebrow">ZEPHYRTRADE / METHODOLOGY</p><h1>What the numbers mean</h1><p class="lead">A browser research desk for inspecting synthetic wind-market assumptions and hypothetical energy offers.</p><h2>Data provenance and scope</h2><p>The supplied research pipeline generates synthetic wind, weather and price tables. The browser ships a validated observation snapshot rather than a live data feed. It contains 3,888 retained hourly test observations, nine strategies and one 30 MW synthetic Ronne Coastal Proxy site. The snapshot covers 20 July–31 December 2024 UTC.</p><p>There are 53 absent hours within that test span. The original pipeline removed 319 negative-price hours across its full generated source period. The snapshot is therefore not an unfiltered calendar backtest. Supporting source-file hashes and provenance are available in the app’s Method &amp; evidence view and public repository.</p><p>For context, see the <a href="https://mkgrid.co.technology/">separate MKGrid hybrid-energy research preview</a>. It describes a separate hybrid model and is not part of this ZephyrTrade dataset or its comparisons.</p><h2>Forecasts, offers and revenue</h2><p>The application compares forecast-based and direct-offer strategies. Overview presents the supplied backtest; Model arena compares the nine strategies; Data explorer makes retained observations inspectable. Strategy lab calculates a hypothetical offer from editable scenario assumptions using a weighted-quantile method.</p><p>The portable browser engine runs locally in JavaScript. An optional local Python service adds a separate SciPy linear-program cross-check. The public website does not provide that Python service, and changing filters does not train a new model.</p><h2>Interpreting comparisons</h2><p>Perfect foresight knows actual production and serves as an analytical benchmark, not an operational forecast. Forecast issuance, gate-closure availability, current market rules, transaction costs and real settlement data are not validated. Synthetic capture percentages do not establish live trading performance.</p><p>The scenario calculator permits negative prices under its stated price-order assumptions. That does not restore observations excluded from the historical snapshot. Read the visible units and assumptions before comparing results.</p><h2>Reproducibility</h2><p>The <a href="${config.publicSource}/blob/main/QUALITY_REPORT.md">quality report</a> records verification and limits; <a href="${config.publicSource}/actions">CI runs</a> show source checks. The browser export records its source revision and runtime SHA-256 in <a href="/app.json">app.json</a>. Passing software checks is not validation of a real trading service.</p><h2>Save and export</h2><p>Named scenarios use browser-local storage. Export JSON backups before clearing browser data or moving devices. Storage is specific to this origin; scenarios saved on MKLab or another host are not automatically transferred here. CSV exports support inspection of the bundled data.</p><p><a class="button primary" href="/run/">Explore the research app ↗</a></p></article>`;
write('methodology/index.html',page(origin+'/methodology/','ZephyrTrade Methodology | Data, Offers & Limitations','Understand ZephyrTrade’s synthetic dataset, weighted-quantile offers, backtest exclusions, local storage and reproducible research boundaries.',methodology));
const about=`<article class="document"><p class="eyebrow">ZEPHYRTRADE / ABOUT</p><h1>Research you can inspect.</h1><p class="lead">ZephyrTrade is maintained by Mohammad Rezwan Khan as a research and learning application for synthetic wind-market scenarios.</p><h2>Author and public source</h2><p><a href="https://mrkhan.co.technology/">Mohammad Rezwan Khan</a> maintains ZephyrTrade. <a href="https://github.com/mohammadrezwankhan">His GitHub profile</a> identifies the public source maintainer. The <a href="${config.publicSource}">public repository</a> contains the source, supporting documentation, verification reports and contribution guidance. First-party source is available under the MIT license; bundled material retains its applicable notices.</p><h2>What this website provides</h2><p>This free static browser edition runs the supplied JavaScript research interface. It includes a factual overview, methodology, synthetic observation snapshot and optional machine-readable references. No account or sign-in is required.</p><h2>Privacy and local state</h2><p>Saved scenarios remain on your device in browser-local storage. The application has no external analytics scripts, live market provider, broker connection or external AI call. Cloudflare delivers the site and processes normal web requests. Use the app’s export functions to keep a backup; local saves are not automatically shared between domains or devices.</p><h2>Questions and corrections</h2><p>Use the public repository’s <a href="${config.publicSource}/blob/main/SUPPORT.md">support guide</a> for questions and <a href="${config.publicSource}/blob/main/SECURITY.md">security reporting instructions</a> for vulnerabilities. <a href="/methodology/">Methodology</a> explains the data and model limits.</p><p>Explore the wider <a href="https://mklab.co.technology/">MKLab browser collection</a> or the separate <a href="https://khanlab.co.technology/">Datacenter Twin Lab course</a>.</p></article>`;
write('about/index.html',page(origin+'/about/','About ZephyrTrade | Author, Source & Privacy','Learn who maintains ZephyrTrade, where its public source and methods live, and how the free browser research app stores scenarios.',about));
write('domain.css','.document{max-width:860px;padding:64px 0 72px}.document h1{font-size:clamp(40px,6vw,68px)}.document h2{font-size:30px;margin-top:40px}.document p{max-width:75ch}.masthead nav{flex-wrap:wrap}.masthead .wordmark{white-space:normal}@media(max-width:700px){.document{padding-top:36px}.masthead{flex-wrap:wrap}.masthead nav{justify-content:flex-start}.app-hero h1{font-size:43px}}\n');
if(engineeringHero.enabled)fs.appendFileSync(path.join(out,'domain.css'),'.engineering-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:44px;align-items:center;padding:54px 0 60px;border-top:1px solid var(--line)}.engineering-hero>div,.engineering-hero khan-grid-hero{min-width:0}.engineering-hero h2{margin:0 0 18px}.engineering-hero .lead{margin:0}.engineering-hero khan-grid-hero{width:100%}@media(max-width:700px){.engineering-hero{grid-template-columns:1fr;gap:22px;padding:35px 0 42px}}');
write('favicon.svg',fs.readFileSync(path.join(root,'assets/brand-uniformity/avatar.svg'),'utf8'));
write('robots.txt',`User-agent: *\nAllow: /\n\nUser-agent: Googlebot\nAllow: /\n\nUser-agent: Bingbot\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\n# GPTBot permission covers model training separately from search.\nUser-agent: GPTBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
const homepageSitemapLastmod='2026-12-29';
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/methodology/','/about/'].map(p=>`<url><loc>${origin+p}</loc><lastmod>${p==='/'?homepageSitemapLastmod:config.updated}</lastmod></url>`).join('')+'</urlset>\n');
write('llms.txt',`# ZephyrTrade\n\nA free browser research application maintained by Mohammad Rezwan Khan. It explores synthetic wind-market observations and hypothetical offers, with no live prices or real trades.\n\n- [Overview](${origin}/)\n- [Browser app](${origin}/run/)\n- [Methodology and data limits](${origin}/methodology/)\n- [Author, source and privacy](${origin}/about/)\n- [Machine-readable app facts](${origin}/app.json)\n- [Public source](${config.publicSource})\n\n## Maintainer and related research\nMaintainer: [Mohammad Rezwan Khan](${maintainerUrl}); unified identity: ${maintainerId}.\n\n- [Engineering profile and publications](${maintainerUrl})\n- [Separate MKGrid hybrid-energy research preview](https://mkgrid.co.technology/)\n\n## Dataset\n3,888 retained hourly test observations; nine strategies; one 30 MW synthetic site; 20 July–31 December 2024 UTC; 53 absent hours in that span. The source pipeline excluded negative-price observations. This is not live market data or an unfiltered calendar backtest.\n\n## Boundaries\nBrowser calculations use JavaScript. The optional Python/SciPy cross-check runs locally and is not hosted here. Changing filters does not train new models. Scenarios are stored locally and should be exported for backup.\n\nThis optional text supplements the visible pages; it does not guarantee search rankings or AI citations.\n`);
/** @param {string} file @param {string} source */
const staticPageText=(file,source)=>extractStaticPageText(fs.readFileSync(path.join(out,file),'utf8'),source);
const fullTextPages=[
 staticPageText('index.html',site.canonical),
 staticPageText('about/index.html',origin+'/about/'),
 staticPageText('methodology/index.html',origin+'/methodology/')
];
 write('llms-full.txt',`# ZephyrTrade full page text\n\nExtracted from the published static HTML generated by this build. It covers the overview, about and methodology pages; interactive application states and external sources are not included.\n\n${fullTextPages.join('\n\n') }\n`);
 write(indexNowKey+'.txt',indexNowKey+'\n');
write('404.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page not found | ZephyrTrade</title><h1>Page not found</h1><p><a href="/">Return to ZephyrTrade</a></p></html>`);
write('_headers',addEngineeringHeroFramePolicy(`/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${runtimeHeaderBlock(runtime)}  X-Robots-Tag: noindex, follow\nhttps://${site.project}.pages.dev/*\n  X-Robots-Tag: noindex, follow\nhttps://:preview.${site.project}.pages.dev/*\n  X-Robots-Tag: noindex, follow\n`,engineeringHero.contentSecurityPolicy));
write('_redirects','# Domain aliases use Cloudflare zone Redirect Rules.\n/index.html / 301\n/run /run/ 301\n/methodology /methodology/ 301\n/about /about/ 301\n/apps/zephyrtrade/ / 301\n/apps/zephyrtrade/run/ /run/ 301\n');
console.log(JSON.stringify({project:site.project,output:out,canonical:site.canonical,sourceRevision:facts.sourceRevision,runtimeSha256:facts.runtimeSha256}));
