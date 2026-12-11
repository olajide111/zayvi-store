'use client';
import {createContext} from 'react';
import {HAMMY_ADMIN_PREVIEW_PATH} from './hammy-review-path';

/** Where Hammy's shop lives for this visitor: the admin preview path (default) or '/' on the private review hostname. */
export const HammyBaseContext=createContext<string|undefined>(undefined);
export function hammyRebase(href:string,base?:string){
 return base?href.replace(HAMMY_ADMIN_PREVIEW_PATH,base):href;
}
