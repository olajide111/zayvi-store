import {ARTWORK_BASE} from './hammy-fulfilment-map';

/**
 * Colour-accurate pictures for the Hammy print products. Each is Printful's own photo of that garment in that colour
 * with the approved artwork placed on top, so a colour change shows the real colour. They are illustrations, not Printful
 * proofs, and the shop says so. The hoodie is left out: its design prints on the back and Printful only photographs the front.
 * Positions are percentages of the 7:10 garment photo: [left, top, width].
 */
const P='https://files.cdn.printful.com/products/';
export type HammyColourPhoto={garment:string;art:string;box:[number,number,number]};

const tee=(file:string):HammyColourPhoto=>({garment:`${P}71/${file}.jpg`,art:`${ARTWORK_BASE}build-slowly-navy.png`,box:[30,29,40]});
const crop=(file:string):HammyColourPhoto=>({garment:`${P}636/${file}.jpg`,art:`${ARTWORK_BASE}quiet-confidence-crop-navy.png`,box:[30,25,40]});
const cap=(file:string):HammyColourPhoto=>({garment:`${P}206/${file}.jpg`,art:`${ARTWORK_BASE}steady-mark-navy.png`,box:[38,33,24]});

export const HAMMY_COLOUR_PHOTOS:Record<string,HammyColourPhoto>={
 'hammy-print-build-slowly-tee|White':tee('4011_1752236284'),
 'hammy-print-build-slowly-tee|Ash':tee('4026_1752236278'),
 'hammy-print-build-slowly-tee|Light Blue':tee('4096_1752236281'),
 'hammy-print-steady-always-polo|White':{garment:`${P}670/16772_1681385734.jpg`,art:`${ARTWORK_BASE}steady-mark-navy.png`,box:[57,33,10]},
 'hammy-print-quiet-confidence-crop|Pale Pink':crop('17255_1685446596'),
 'hammy-print-quiet-confidence-crop|Bone':crop('20233_1725357431'),
 'hammy-print-quiet-confidence-crop|Ecru':crop('16099_1663933348'),
 'hammy-print-steady-always-cap|Light Blue':cap('7856_1584455357'),
 'hammy-print-steady-always-cap|Pink':cap('7858_1584455412'),
 'hammy-print-steady-always-cap|Stone':cap('7859_1584455468'),
};
export function hammyColourPhoto(productId:string,colour:string,map:Record<string,HammyColourPhoto>=HAMMY_COLOUR_PHOTOS):HammyColourPhoto|undefined{return map[`${productId}|${colour}`];}
