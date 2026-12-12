/**
 * SVG uploads are blocked (#13), including an SVG sent with a false "image/png" type.
 * Found on staging: the Flows upload and the payment-screenshot upload only read the
 * type the browser declared, so a renamed SVG (script included) was stored as is.
 */
const { checkImageUpload } = require('../utils/storageProvider');

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const png = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D]);
const jpg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46, 0x49, 0x46, 0, 1]);

test('an SVG declared as PNG is refused, whatever its name', () => {
    expect(checkImageUpload({ mimetype: 'image/png', originalname: 'x.png', buffer: svg })).toMatch(/not a real/);
    expect(checkImageUpload({ mimetype: 'image/png', originalname: 'x.svg', buffer: svg })).toMatch(/not a real/);
});

test('an image declared as SVG is refused', () => {
    expect(checkImageUpload({ mimetype: 'image/svg+xml', originalname: 'x.svg', buffer: svg })).toMatch(/SVG is not supported/);
});

test('a real PNG or JPG passes, and keeps its name', () => {
    const a = { mimetype: 'image/png', originalname: 'photo.png', buffer: png };
    const b = { mimetype: 'image/jpeg', originalname: 'photo.JPEG', buffer: jpg };
    expect(checkImageUpload(a)).toBeNull();
    expect(checkImageUpload(b)).toBeNull();
    expect(a.originalname).toBe('photo.png');
    expect(b.originalname).toBe('photo.JPEG');
});

test('a real PNG named .svg is stored as .png, so it is never served as SVG', () => {
    const f = { mimetype: 'image/png', originalname: 'logo.svg', buffer: png };
    expect(checkImageUpload(f)).toBeNull();
    expect(f.originalname).toBe('logo.png');
    const g = { mimetype: 'image/jpeg', originalname: 'noext', buffer: jpg };
    expect(checkImageUpload(g)).toBeNull();
    expect(g.originalname).toBe('noext.jpg');
});

test('non-image files are left to their own filters', () => {
    expect(checkImageUpload({ mimetype: 'application/pdf', originalname: 'a.pdf', buffer: Buffer.from('%PDF-1.4') })).toBeNull();
    expect(checkImageUpload({ mimetype: 'video/mp4', originalname: 'a.mp4', buffer: Buffer.alloc(16) })).toBeNull();
});
