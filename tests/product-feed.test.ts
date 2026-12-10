import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProductFeedXml, feedBlockers, feedItems} from '../lib/seo/feed';

const live = {id: 'p1', canonicalCode: 'ZV-1', name: 'Glass Bottle & Tea "Infuser"', price: 12.17, currency: 'GBP', marketCode: 'GB',
  status: 'active', lifecycleStatus: 'active', publicationStatus: 'published', availabilityStatus: 'available',
  image: 'https://d1.cloudfront.net/products/a.png', images: ['https://d1.cloudfront.net/products/a.png', 'https://d1.cloudfront.net/products/b.png', 'http://bad/x.png'],
  longDesc: 'Overview: 1. Leak proof 2. Heat resistant Specification: Capacity: 400ML Material: glass Package Content : Bottle *1'};
const args = (products: any[]) => ({origin: 'https://zayvi.store', market: 'GB' as const, products});

test('a live published product becomes one feed item with safe, escaped fields', () => {
  const xml = buildProductFeedXml(args([live]));
  assert.match(xml, /<g:id>ZV-1<\/g:id>/);
  assert.match(xml, /<g:title>Glass Bottle &amp; Tea &quot;Infuser&quot;<\/g:title>/);
  assert.match(xml, /<g:price>12\.17 GBP<\/g:price>/);
  assert.match(xml, /<g:link>https:\/\/zayvi\.store\/product\/p1\?market=GB<\/g:link>/);
  assert.match(xml, /<g:additional_image_link>https:\/\/d1\.cloudfront\.net\/products\/b\.png/);
  assert.doesNotMatch(xml, /http:\/\/bad/);
  assert.match(xml, /Leak proof\. Heat resistant\./);
  assert.match(xml, /<g:identifier_exists>no<\/g:identifier_exists>/);
});

test('unpublished, out of stock, wrong market, photo-less and zero-price products are left out', () => {
  const bad = [
    {...live, id: 'a', publicationStatus: 'pending_review'},
    {...live, id: 'b', availabilityStatus: 'out_of_stock'},
    {...live, id: 'c', marketCode: 'NG'},
    {...live, id: 'd', image: ''},
    {...live, id: 'e', image: 'http://insecure/x.png'},
    {...live, id: 'f', price: 0},
  ];
  assert.equal(feedItems(args(bad)).length, 0);
  assert.equal(feedItems(args([live, ...bad])).length, 1);
});

test('the feed never carries cost, supplier or claim fields', () => {
  const xml = buildProductFeedXml(args([{...live, unitCost: 2.5, supplierSku: 'CJ-9', rating: 4.9, reviews: 100}]));
  assert.doesNotMatch(xml, /2\.5|CJ-9|rating|review|unitCost/i);
});

test('the Products page reasons agree with the feed: no reasons exactly when the product is in the feed', () => {
  const variants = [
    live,
    {...live, id: 'a', publicationStatus: 'pending_review'},
    {...live, id: 'b', availabilityStatus: 'out_of_stock'},
    {...live, id: 'c', marketCode: 'NG'},
    {...live, id: 'd', image: ''},
    {...live, id: 'e', image: 'http://insecure/x.png'},
    {...live, id: 'f', price: 0},
    {...live, id: 'g', status: 'paused'},
    {...live, id: 'h', lifecycleStatus: 'draft'},
    {...live, id: 'i', currency: 'NGN'},
    {...live, id: 'j', name: '  '},
  ];
  for (const product of variants) {
    const inFeed = feedItems(args([product])).length === 1;
    assert.equal(feedBlockers(product as any, 'GB').length === 0, inFeed, `product ${product.id}`);
  }
});

test('reasons are plain words, and a photo that is hidden gives the photo reason', () => {
  assert.deepEqual(feedBlockers(live as any, 'GB'), []);
  assert.deepEqual(feedBlockers({...live, image: ''} as any, 'GB'), ['no photo the shop can show']);
  assert.deepEqual(feedBlockers({...live, publicationStatus: 'pending_review', image: ''} as any, 'GB'), ['not published', 'no photo the shop can show']);
});
