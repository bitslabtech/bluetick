import { CreditCard, Package, SquarePlay, TicketPercent } from 'lucide-react';
import backpack from '../../assets/locked-feature/backpack.webp';
import bag from '../../assets/locked-feature/bag.webp';
import rack from '../../assets/locked-feature/rack.webp';
import roses from '../../assets/locked-feature/roses.webp';
import shirt from '../../assets/locked-feature/shirt.webp';
import sneakers from '../../assets/locked-feature/sneakers.webp';

// The example store. One product, the linen shirt, is followed from the builder to the shop counter.
// Photos: StockSnap, CC0 (free for commercial use, no credit needed).

export const PHOTOS = { rack, roses };
export const STORE = { name: 'Threadly', about: 'Everyday linen and summer whites', video: 'Summer whites' };
export const STORE_PATH = '/store/threadly';
export const STORE_LINK = `${window.location.host}${STORE_PATH}`;

export const PRODUCTS = [
    { id: 'shirt', name: 'Linen Shirt', type: 'Shirts', price: 1499, was: 1899, src: shirt, at: '50% 60%', stock: 12 },
    { id: 'bag', name: 'Straw Bag', type: 'Bags', price: 1250, src: bag, stock: 7 },
    { id: 'sneakers', name: 'Sneakers', type: 'Shoes', price: 2199, src: sneakers, stock: 15 },
    { id: 'backpack', name: 'Backpack', type: 'Bags', price: 2450, src: backpack, stock: 6 },
];
export const SHIRT = PRODUCTS[0];
export const SIZES = ['S', 'M', 'L'];
export const SIZE = 'M';

export const PROMO = { code: 'NEW200', off: 200 };
export const TOTAL = SHIRT.price - PROMO.off;
export const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;

// Both customers buy the same shirt with the same code, each paying in their own way
export const BUYERS = {
    whatsapp: { name: 'Meera Nair', phone: '98200 11223', address: '14 Hill Road, Mumbai', order: 'ORD-1048' },
    online: { name: 'Riya Menon', phone: '99300 44556', address: '7 Park Street, Pune', order: 'ORD-1049' },
};
export const COUNTER = { name: 'Anita Rao', phone: '97400 77889', order: 'POS-1012' };

// The cards of the store manager. `y` is from the top of the form, in px.
export const FORM_H = 438;
export const SECTIONS = [
    { id: 'products', title: 'Products', short: 'Products', icon: Package, tint: '#4f46e5', y: 12, h: 128 },
    { id: 'videos', title: 'Shoppable Videos', short: 'Video', icon: SquarePlay, tint: '#db2777', y: 148, h: 96 },
    { id: 'promo', title: 'Promo Codes', short: 'Promo', icon: TicketPercent, tint: '#d97706', y: 252, h: 82 },
    { id: 'checkout', title: 'Checkout', short: 'Checkout', icon: CreditCard, tint: '#0d9488', y: 342, h: 82 },
];
