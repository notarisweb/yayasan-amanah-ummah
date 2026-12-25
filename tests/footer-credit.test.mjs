import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('public shared footer exposes the exact secure developer credit link',()=>{
 const source=readFileSync(new URL('../src/components/PublicChrome.tsx',import.meta.url),'utf8');
 const footer=source.slice(source.indexOf('export function Footer()'),source.indexOf('export function HeroMedia()'));
 assert.match(footer,/<a className="footer-credit" href="https:\/\/senyum\.or\.id" target="_blank" rel="noopener noreferrer">Developed by Mersi Digital<\/a>/);
 assert.equal((footer.match(/Developed by Mersi Digital/g)||[]).length,1);
 const css=readFileSync(new URL('../public/editorial.css',import.meta.url),'utf8');
 assert.match(css,/\.footer \.foot-bottom\{[^}]*flex-wrap:wrap/);
});
