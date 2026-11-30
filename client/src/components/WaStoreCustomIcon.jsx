import React from 'react';
import * as Icons from 'lucide-react';

// The whole icon set (~140 KB), for icons a merchant picked by name in the mobile menu editor.
// Loaded only by stores that use such an icon (see WaStoreMobileBottomMenu).
export default function WaStoreCustomIcon({ name, className }) {
    const IconComp = Icons[name] || Icons.Star;
    return <IconComp className={className} />;
}
