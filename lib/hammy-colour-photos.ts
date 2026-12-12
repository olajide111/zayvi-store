// Same value as ARTWORK_BASE in hammy-fulfilment-map. Repeated here so this file imports nothing (hammy-pilot imports it, and that would otherwise be a cycle).
const ARTWORK_BASE='https://d1a4ubvkp2b6va.cloudfront.net/print-designs/';

/**
 * Colour-accurate pictures for the Hammy print products. Each is Printful's own photo of that garment in that colour
 * with the approved artwork placed on top, so a colour change shows the real colour. They are illustrations, not Printful
 * proofs, and the shop says so. The hoodie is left out: its design prints on the back and Printful only photographs the front.
 * Positions are percentages of the 7:10 garment photo: [left, top, width].
 */
const P='https://files.cdn.printful.com/products/';
const A='/hammy-art/shop/';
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

/** Second range. Navy artwork on light garments, white artwork on dark ones. Positions were checked against Printful's photos of each garment. */
const photo=(garment:string,art:string,box:[number,number,number]):HammyColourPhoto=>({garment:`${P}${garment}.jpg`,art:`${A}${art}.png`,box});
const lst=(g:string,dark:boolean)=>photo(g,dark?'good-energy-white':'good-energy-navy',[33,31.1,34]);
const swt=(g:string,dark:boolean)=>photo(g,dark?'london-lagos-white':'london-lagos-navy',[31,28.5,38]);
const hoo=(g:string,dark:boolean)=>photo(g,dark?'quiet-confidence-white':'quiet-confidence-navy',[32,30.4,36]);
const ovt=(g:string,dark:boolean)=>photo(g,dark?'steady-mark-white':'steady-mark-navy',[40.5,23.4,18]);
const bni=(g:string,dark:boolean)=>photo(g,dark?'cap-mark-white':'cap-mark-navy',[35,38.5,30]);
const ccp=(g:string,dark:boolean)=>photo(g,dark?'cap-mark-white':'cap-mark-navy',[35,30.5,30]);
Object.assign(HAMMY_COLOUR_PHOTOS,{
 'hammy-print-good-energy-long-sleeve|White':lst('356/10141_1556619718',false),
 'hammy-print-good-energy-long-sleeve|Navy':lst('356/10123_1556619717',true),
 'hammy-print-good-energy-long-sleeve|Black':lst('356/10098_1732542285',true),
 'hammy-print-london-lagos-sweatshirt|Bone':swt('1389/25682_1760442785',false),
 'hammy-print-london-lagos-sweatshirt|Athletic Heather':swt('1389/25649_1760442785',false),
 'hammy-print-london-lagos-sweatshirt|Black':swt('1389/25626_1760442785',true),
 'hammy-print-quiet-confidence-relax-hoodie|Bone':hoo('734/25475_1759727675',false),
 'hammy-print-quiet-confidence-relax-hoodie|Athletic Heather':hoo('734/18812_1759727675',false),
 'hammy-print-quiet-confidence-relax-hoodie|Black':hoo('734/19198_1759727675',true),
 'hammy-print-steady-always-oversized-tee|Faded Bone':ovt('713/17570_1787750427',false),
 'hammy-print-steady-always-oversized-tee|Faded White':ovt('713/52804_1787750427',false),
 'hammy-print-steady-always-oversized-tee|Faded Black':ovt('713/17569_1787750428',true),
 'hammy-print-steady-always-beanie|White':bni('451/11732_1601557427',false),
 'hammy-print-steady-always-beanie|Black':bni('451/11733_1601559135',true),
 'hammy-print-steady-always-beanie|French Navy':bni('451/11736_1601557342',true),
 'hammy-print-steady-always-coastal-cap|Ivory':ccp('1686/53146_1787575129',false),
 'hammy-print-steady-always-coastal-cap|Black':ccp('1686/53139_1787575097',true),
 'hammy-print-steady-always-coastal-cap|Blue Jean':ccp('1686/53140_1787575107',true),
});
export function hammyColourPhoto(productId:string,colour:string,map:Record<string,HammyColourPhoto>=HAMMY_COLOUR_PHOTOS):HammyColourPhoto|undefined{return map[`${productId}|${colour}`];}
