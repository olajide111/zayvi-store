import {ALL_STUDIO_THEMES} from './theme-registry';
import {hammyColourPhoto} from './hammy-colour-photos';
import type {StudioProduct} from './theme-studio';

/** `launch` (default) shows only the five real print-on-demand products. `demo` adds the older stock-photo styles for design previews and tests. */
export const HAMMY_CATALOGUE_MODE:'launch'|'demo'=process.env.NEXT_PUBLIC_HAMMY_CATALOGUE==='demo'?'demo':'launch';
/** Departments for supplier-sourced (CJ) products. Preview only: these products are held and cannot be sold. */
export const HAMMY_SUPPLIER_DEPARTMENTS=['Home & Storage','Kitchen','Pets','Travel & Beauty'];
// A design brief, not a tenant ID, active store context or live catalogue.
export const HAMMY_PILOT={
 name:'Hammy Store',industry:'General fashion',themeId:'atelier',
 headline:'Style for every generation.',
 colours:{canvas:'#F7F8FB',ink:'#171B29',accent:'#2846C8'},
 departments:HAMMY_CATALOGUE_MODE==='launch'?['Women','Men','Accessories',...HAMMY_SUPPLIER_DEPARTMENTS]:['Women','Men','Kids','Baby','Sportswear','Footwear','Accessories','Traditional',...HAMMY_SUPPLIER_DEPARTMENTS],
 status:'design-preview' as const,
};
export const HAMMY_THEME=ALL_STUDIO_THEMES.find(theme=>theme.id===HAMMY_PILOT.themeId)!;
const babyPhoto='https://images.unsplash.com/photo-1768693602418-260d828b878d?auto=format&fit=crop&w=1000&q=80';
const kidsPhoto='https://images.unsplash.com/photo-1777397660834-67c6d0eabe15?auto=format&fit=crop&w=1000&q=80';
const note='Demonstration catalogue entry and example GBP price. The editorial image may not show the exact garment. Sizes, materials, stock and selling countries must be supplied before this becomes a real product.';
export type HammyProduct=StudioProduct&{colourImages?:Record<string,string>;images:string[];sizes:string[];colours:string[];department:string;kind:string};
const shirt='https://images.unsplash.com/photo-1722310752951-4d459d28c678?auto=format&fit=crop&w=1200&q=80';
const sports='https://images.unsplash.com/photo-1774414489812-f863c5bd32f4?auto=format&fit=crop&w=1200&q=80';
const shoes='https://images.unsplash.com/photo-1637437757614-6491c8e915b5?auto=format&fit=crop&w=1200&q=80';
const shoeDetail='https://images.unsplash.com/photo-1637437735621-22472eee4875?auto=format&fit=crop&w=1200&q=80';
const HAMMY_DEMO_PRODUCTS:HammyProduct[]=[
 {id:'hammy-demo-women-denim',name:'Everyday denim edit',category:'Women',image:'/demo-photos/denim.webp',price:45},
 {id:'hammy-demo-men-layers',name:'Everyday outerwear edit',category:'Men',image:'/demo-photos/puffer.webp',price:65},
 {id:'hammy-demo-kids-layers',name:'Kids’ everyday edit',category:'Kids',image:kidsPhoto,price:28},
 {id:'hammy-demo-baby-soft',name:'Baby soft essentials',category:'Baby',image:babyPhoto,price:18},
 {id:'hammy-demo-women-occasion',name:'Occasionwear edit',category:'Women',image:'/demo-photos/textiles-display.webp',price:55},
 {id:'hammy-demo-men-denim',name:'Men’s denim edit',category:'Men',image:'/demo-photos/denim.webp',price:48},
 {id:'hammy-demo-kids-everyday',name:'Kids’ summer edit',category:'Kids',image:kidsPhoto,price:24},
 {id:'hammy-demo-baby-layers',name:'Baby layering edit',category:'Baby',image:babyPhoto,price:22},
 {id:'hammy-demo-sports',name:'Activewear edit',category:'Sportswear',image:sports,price:38},
 {id:'hammy-demo-sports-tee',name:'Training essentials',category:'Sportswear',image:shirt,price:24},
 {id:'hammy-demo-trainers',name:'Running trainers',category:'Footwear',image:shoes,price:62},
 {id:'hammy-demo-accessory',name:'Everyday accessories edit',category:'Accessories',image:'/demo-photos/textiles-detail.webp',price:16},
 {id:'hammy-demo-traditional',name:'Traditional occasion edit',category:'Traditional',image:'/demo-photos/textiles-display.webp',price:75},
 {id:'hammy-demo-tee',name:'Everyday cotton tee',category:'Men',image:shirt,price:22},
].map(product=>({...product,currency:'GBP',description:note,
 department:['Women','Men','Kids','Baby'].includes(product.category)?product.category:product.id==='hammy-demo-sports'?'Women':product.id==='hammy-demo-sports-tee'?'Men':'All',
 kind:['Sportswear','Footwear','Accessories','Traditional'].includes(product.category)?product.category:'Everyday',
 images:product.category==='Footwear'?[shoes,shoeDetail]:product.category==='Baby'?[product.image,kidsPhoto]:product.category==='Kids'?[product.image,babyPhoto]:product.category==='Traditional'||product.category==='Accessories'?[product.image,'/demo-photos/textiles-detail.webp','/demo-photos/textiles-display.webp']:[product.image,shirt],
 sizes:product.category==='Baby'?['0–3 months','3–6 months','6–12 months']:product.category==='Kids'?['2–3 years','4–5 years','6–7 years','8–10 years','11–13 years']:product.category==='Footwear'?['UK 4','UK 5','UK 6','UK 7','UK 8','UK 9']:product.category==='Accessories'?['One size']:['XS','S','M','L','XL','XXL'],
 colours:product.category==='Footwear'?['Blue / white']:product.category==='Baby'||product.category==='Kids'?['Natural','Blue']:['As pictured','Black'],
}));
// Real print-on-demand styles (Printful variants mapped and test-drafted). Prices are proposed GBP prices incl. margin, excluding VAT.
// Images are Printful mockups of the sample colour (verified placement; print legibility still needs a physical sample). Checkout is not connected: these are not yet orderable.
/** Colour-specific mockups, added here as each Printful mockup file is hosted: 'product-id|Colour' -> image path.
 *  A colour without an entry shows the product's main picture. Never tint a photo to imitate a colour. */
export const HAMMY_COLOUR_IMAGES:Record<string,string>={};
export function hammyColourImage(productId:string,colour:string,map:Record<string,string>=HAMMY_COLOUR_IMAGES):string|undefined{return map[`${productId}|${colour}`];}
const hammyFirstPhoto=(id:string,colour:string)=>hammyColourPhoto(`hammy-print-${id}`,colour)?.garment||`/hammy-prints/hammy-print-${id}.webp`;
const printNote='Printed to order. The picture is a mockup in one colour; other colours are printed the same way.';
const print=(id:string,name:string,category:string,department:string,price:number,sizes:string[],colours:string[],overlay=false):HammyProduct=>({
 id:`hammy-print-${id}`,name,category,department,kind:'Printed to order',price,currency:'GBP',description:printNote,
 colourImages:Object.fromEntries(colours.flatMap(c=>{const img=hammyColourImage(`hammy-print-${id}`,c);return img?[[c,img]]:[];})),image:overlay?hammyFirstPhoto(id,colours[0]):`/hammy-prints/hammy-print-${id}.webp`,images:[overlay?hammyFirstPhoto(id,colours[0]):`/hammy-prints/hammy-print-${id}.webp`],sizes,colours,
});
export const HAMMY_PRINT_PRODUCTS:HammyProduct[]=[
 print('build-slowly-tee','Build Slowly tee','Men','All',28,['S','M','L','XL'],['White','Ash','Light Blue']),
 print('still-becoming-hoodie','Still Becoming hoodie','Men','All',55,['S','M','L','XL','2XL'],['White','Light Blue','Light Pink']),
 print('steady-always-polo','Steady Always polo','Men','All',38,['S','M','L','XL','2XL'],['White']),
 print('quiet-confidence-crop','Quiet Confidence crop top','Women','Women',30,['XS','S','M','L','XL'],['Pale Pink','Bone','Ecru']),
 print('steady-always-cap','Steady Always dad cap','Accessories','All',32,['One size'],['Light Blue','Pink','Stone']),
 print('steady-always-long-sleeve','Steady, always. long-sleeve tee','Men','All',36,['S','M','L','XL','2XL'],['White','Navy','Black'],true),
 print('still-becoming-sweatshirt','Still Becoming sweatshirt','Men','All',48,['S','M','L','XL','2XL'],['Bone','Athletic Heather','Black'],true),
 print('quiet-confidence-relax-hoodie','Quiet Confidence relax hoodie','Women','Women',58,['S','M','L','XL','2XL'],['Bone','Athletic Heather','Black'],true),
 print('build-slowly-oversized-tee','Build Slowly oversized tee','Women','Women',34,['S','M','L','XL','2XL'],['Faded Bone','Faded White','Faded Black'],true),
 print('hammy-monogram-coastal-cap','Hammy monogram coastal cap','Accessories','All',30,['One size'],['Ivory','Black','Blue Jean'],true),
];
const supplierNote=(lists:string,cost:string)=>`Held preview. Supplier: CJ Dropshipping (ships from China, about 1 to 3 weeks). Supplier price ${cost}, ${lists} lists on CJ on 12 Dec 2026. Price shown is indicative. Photo, supplier connection, quality check and UK delivery terms are still to be confirmed before this can be sold.`;
const supplier=(id:string,name:string,category:string,price:number,lists:string,cost:string):HammyProduct=>({
 id:`hammy-cj-${id}`,name,category,department:category,kind:'Supplier item (held)',price,currency:'GBP',description:supplierNote(lists,cost),
 image:'/hammy-supplier/photo-pending.svg',images:['/hammy-supplier/photo-pending.svg'],sizes:['One size'],colours:['Standard'],
});
/** Held: not in the backend seed, no supplier order can be placed, checkout stays off. */
export const HAMMY_SUPPLIER_HELD_PRODUCTS:HammyProduct[]=[
 supplier('car-seat-organiser','Car seat storage organiser','Home & Storage',14.99,'8,899','$5.04 to $14.22'),
 supplier('car-handbag-holder','Car storage handbag holder','Home & Storage',12.99,'2,110','$4.74'),
 supplier('cable-organiser','Electronics cable organiser','Home & Storage',16.99,'2,100+','about $11.95, free shipping'),
 supplier('shower-phone-box','Shower phone box','Home & Storage',8.99,'2,671','$3.53'),
 supplier('garlic-crusher','Garlic crusher and chopper','Kitchen',8.99,'4,661','$3.36'),
 supplier('onion-holder-slicer','Onion holder slicer','Kitchen',11.99,'3,389','$7.98'),
 supplier('ice-cube-mould','Silicone ice cube mould','Kitchen',7.99,'3,286','$1.45 to $4.35'),
 supplier('sink-drain-rack','Sink drain rack','Kitchen',14.99,'1,427','$6.42 to $9.18'),
 supplier('pet-hair-steam-brush','Pet hair remover steam brush','Pets',12.99,'4,319','$3.86 to $14.76'),
 supplier('pet-water-fountain','Stainless pet water fountain','Pets',19.99,'3,787','$2.94 to $32.93'),
 supplier('grooming-brush','3-in-1 steam grooming brush','Pets',8.99,'2,998','$1.13 to $2.00'),
 supplier('dog-waste-dispenser','LED dog waste bag dispenser','Pets',6.99,'2,633','$0.64 to $0.66'),
 supplier('dog-cooling-mat','Dog cooling mat','Pets',12.99,'2,196','$1.11 to $7.53'),
 supplier('travel-cosmetic-bag','Travel cosmetic bag','Travel & Beauty',9.99,'7,039','about $1.50'),
 supplier('led-makeup-mirror-box','LED makeup storage mirror box','Travel & Beauty',14.99,'5,297','$1.50'),
 supplier('packing-set','8-piece luggage packing set','Travel & Beauty',14.99,'4,347','$2.27 to $9.78'),
];
export const HAMMY_SAMPLE_PRODUCTS:HammyProduct[]=HAMMY_CATALOGUE_MODE==='launch'?[...HAMMY_PRINT_PRODUCTS,...HAMMY_SUPPLIER_HELD_PRODUCTS]:[...HAMMY_DEMO_PRODUCTS,...HAMMY_PRINT_PRODUCTS,...HAMMY_SUPPLIER_HELD_PRODUCTS];
