import denim from '../../assets/locked-feature/kids-jacket.webp';
import dress from '../../assets/locked-feature/kids-dress.webp';
import dungarees from '../../assets/locked-feature/kids-dungarees.webp';
import linen from '../../assets/locked-feature/kids-shirt.webp';
import shorts from '../../assets/locked-feature/kids-shorts.webp';
import tshirts from '../../assets/locked-feature/kids-tshirts.webp';

// The example store: a small kids clothing brand. The product photos are cut from its banner, so they all match.

export { default as BANNER } from '../../assets/locked-feature/kids-banner.webp'; // 8:3, the shape of the banner on a real store
// The store's own domain, never the platform's. It was not registered to anyone when this was written.
export const STORE = { name: 'Tiny Marigold', initials: 'TM', address: '12 Hill Road, Bandra, Mumbai', domain: 'tinymarigold.in' };

export const PRODUCTS = [
    { id: 'dress', name: 'Yellow Dress', category: 'Dresses', price: 899, was: 1199, src: dress },
    { id: 'shirt', name: 'Linen Shirt', category: 'Shirts', price: 699, src: linen, about: 'Soft, breathable linen for everyday play.' },
    { id: 'dungarees', name: 'Dungarees', category: 'Dungarees', price: 999, src: dungarees },
    { id: 'jacket', name: 'Denim Jacket', category: 'Jackets', price: 1299, src: denim },
    { id: 'tshirt', name: 'Cotton T-Shirt', category: 'T-Shirts', price: 349, src: tshirts },
    { id: 'shorts', name: 'Beige Shorts', category: 'Shorts', price: 549, src: shorts },
];
export const [DRESS, SHIRT] = PRODUCTS;
export const SIZES = ['2-3Y', '3-4Y', '4-5Y', '5-6Y'];
export const SIZE = '4-5Y';

// The customer buys the dress and the shirt
export const BUYER = { name: 'Ananya Sharma', phone: '99300 44556', address: '7 Park Street, Pune' };
export const ORDER = 'ORD-1049';
export const TOTAL = DRESS.price + SHIRT.price;
export const rupees = (n) => `₹${n.toLocaleString('en-IN')}`;
