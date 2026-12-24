# Visual assets

`public/cap-alpine.jpg` is the current full-viewport wallpaper behind Cap's cool glacial Liquid Glass UI. It is generated locally with the built-in image generation tool and bundled as a static asset; no image service is called at runtime.

Current generation prompt:

> Generate a wide 16:9 photorealistic landscape photograph (ideally 2560x1440 or highest available wide 16:9 resolution) to use as a calm full-viewport wallpaper behind a personal productivity web app named Cap with Apple Liquid Glass translucent panels. Subject: A serene misty Nordic fjord and calm glassy glacial lake reflecting distant blue-slate alpine mountain ridges in cool early-morning overcast dawn light, with soft drifting silver-blue mist hovering over the water and subtle dark pine silhouettes along a far distant shore. Smooth, sweeping, uncluttered composition with generous calm water and misty sky areas so translucent frosted glass panels look crisp and luminous on top. Palette & lighting: Cool, refreshing tones exclusively — deep slate blue, glacial mist blue, muted cool teal, soft eucalyptus-sage, pale silver-blue clouds. Medium-deep balanced luminosity (neither dark black night nor blinding bright white snow). Natural atmospheric depth like a refined macOS desktop nature wallpaper. Strict exclusions: NO warm sunset, NO orange, NO yellow, NO amber, NO golden hour glow, NO brown desert or sand, NO neon cyan, NO people, NO boats, NO buildings, NO text, NO logos, NO watermarks, NO borders, NO fantasy or abstract 3D graphics.

`public/cap-dunes.png` is kept in `public/` as the previous warm desert backdrop asset (no longer referenced by CSS).

The glass material uses translucent cool-slate fills, high backdrop blur and saturation, Fresnel specular edge reflections, and recessed input/segment wells. An opaque slate fallback is provided for browsers without `backdrop-filter` support. UI icons are handwritten SVG paths in `src/shared/components/Icon.tsx`.
