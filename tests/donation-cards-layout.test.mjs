import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../src/styles/donation.css',import.meta.url),'utf8');
const component=readFileSync(new URL('../src/components/DonationCards.tsx',import.meta.url),'utf8');

test('homepage donation banner matches 16:9 artwork and fills its frame',()=>{
  assert.match(css,/\.donation-home \.donation-card-media\{[^}]*aspect-ratio:16\/9(?:;|\})/);
  assert.match(css,/\.donation-home \.donation-card-media \.donation-cover\{[^}]*width:100%;height:100%;object-fit:cover;object-position:center/);
  assert.doesNotMatch(component,/donation-cover-ambient/);
});

test('donation banner still supports lazy image loading and fallback',()=>{
  assert.match(component,/<img className="donation-cover"[^>]*loading="lazy"[^>]*onError=\{onImageError\}/);
  assert.match(component,/className="donation-image-fallback"/);
});
