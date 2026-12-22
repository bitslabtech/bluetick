import chair from '../../assets/locked-feature/chair.webp';
import lamp from '../../assets/locked-feature/lamp.webp';
import room from '../../assets/locked-feature/room.webp';
import vases from '../../assets/locked-feature/vases.webp';

// The example veCard. Photos: StockSnap, CC0 (free for commercial use, no credit needed).

export const OWNER = { name: 'Kabir Shah', role: 'Owner', shop: 'Oak & Clay Home', phone: '98765 43210' };
export const PATH = '/vecards/oak-and-clay';
export const LINK = `${window.location.host}${PATH}`;
export const READY_MESSAGE = 'Hi, I saw your veCard';

export const GALLERY = [
    { id: 'lamp', name: 'Desk lamp', price: '₹2,499', src: lamp },
    { id: 'chair', name: 'Leather chair', price: '₹8,900', src: chair },
    { id: 'vase', name: 'Ribbed vase', price: '₹1,250', src: vases },
    { id: 'video', name: 'Our new collection', price: '', src: room, video: true },
];
