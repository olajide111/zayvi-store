import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {adminGroups,isAdminRouteActive} from '../components/admin/admin-navigation';
import DefaultStorePage from '../app/admin/pilots/default/page';
import HammyStorePage from '../app/admin/pilots/hammy/page';
import StorePilotsPage from '../app/admin/pilots/page';
test('Default and Hammy have independent store tabs with exclusive active routes',()=>{
 const stores=adminGroups.find(group=>group.label==='Stores');assert(stores);
 assert.deepEqual(stores.items.map(item=>[item.title,item.href]),[['Stores & pilots','/admin/pilots'],['Store Templates','/admin/pilots/default'],['Hammy pilot','/admin/pilots/hammy']]);
 assert(isAdminRouteActive('/admin/pilots','/admin/pilots'));
 assert(!isAdminRouteActive('/admin/pilots/hammy','/admin/pilots'));
 assert(!isAdminRouteActive('/admin/pilots/default/demo','/admin/pilots'));
 for(const suffix of ['','/photos','/preview']){
  assert(isAdminRouteActive('/admin/pilots/hammy'+suffix,'/admin/pilots/hammy'));
  assert(!isAdminRouteActive('/admin/pilots/hammy'+suffix,'/admin/pilots/default'));
 }
 assert(isAdminRouteActive('/admin/pilots/default/demo','/admin/pilots/default'));
 assert(!isAdminRouteActive('/admin/pilots/default/demo','/admin/pilots/hammy'));
});
test('Default Store overview is a baseline reference rather than a combined Hammy page',()=>{
 const html=renderToStaticMarkup(<DefaultStorePage/>);
 assert.match(html,/>Store Templates<\/h1>/);assert.match(html,/Saved baseline · Version 1/);assert.match(html,/Design reference/);
 assert.doesNotMatch(html,/Open Hammy Store|\/pilots\/hammy/);
});
test('Hammy has its own working overview and keeps deferred photo tools collapsed',()=>{
 const html=renderToStaticMarkup(<HammyStorePage/>);
 assert.match(html,/>Hammy Store<\/h1>/);assert.match(html,/Check the shopper journey/);assert.match(html,/Pilot tasks/);
 assert.match(html,/Hammy merchant access/);
 assert.match(html,/Before taking customer orders/);assert.match(html,/Checkout for staff testing/);
 assert.match(html,/Product photos/);assert.doesNotMatch(html,/<details[^>]*\sopen(?:[\s=>])/);
 assert.doesNotMatch(html,/Saved baseline · Version 1|Select photos first/);
});
test('the store directory opens the signed-in merchant workspace without claiming to switch stores',()=>{
 const html=renderToStaticMarkup(<StorePilotsPage/>);
 assert.match(html,/href="\/platform\/app"/);
 assert.match(html,/store linked to their merchant sign-in/);
 assert.match(html,/href="\/admin\/pilots\/hammy"/);
 assert.doesNotMatch(html,/href="\/platform\/app\/workspace|Design Ola/);
});
