import backpack from '../../assets/locked-feature/backpack.webp';
import bag from '../../assets/locked-feature/bag.webp';
import rack from '../../assets/locked-feature/rack.webp';
import roses from '../../assets/locked-feature/roses.webp';
import shirt from '../../assets/locked-feature/shirt.webp';
import sneakers from '../../assets/locked-feature/sneakers.webp';

// The example store. Photos: StockSnap, CC0 (free for commercial use, no credit needed).

export const PHOTOS = { rack, roses };
export const STORE = { name: 'Threadly', address: '12 Hill Road, Bandra, Mumbai' };
export const STORE_PATH = '/store/threadly';
export const STORE_LINK = `${window.location.host}${STORE_PATH}`;

export const PRODUCTS = [
    { id: 'shirt', name: 'Linen Shirt', category: 'Shirts', price: 1499, was: 1899, src: shirt, at: '50% 60%', sizes: true },
    { id: 'bag', name: 'Straw Bag', category: 'Bags', price: 1250, src: bag, about: 'Handwoven, with leather handles. Fits a full day out.' },
    { id: 'sneakers', name: 'Sneakers', category: 'Shoes', price: 2199, src: sneakers, sizes: true },
    { id: 'backpack', name: 'Backpack', category: 'Bags', price: 2450, src: backpack },
];
export const [SHIRT, BAG] = PRODUCTS;
export const SIZES = ['S', 'M', 'L', 'XL'];
export const SIZE = 'M';

// The customer buys the shirt and the bag
export const BUYER = { name: 'Riya Menon', phone: '99300 44556', address: '7 Park Street, Pune' };
export const ORDER = 'ORD-1049';
export const TOTAL = SHIRT.price + BAG.price;
export const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
