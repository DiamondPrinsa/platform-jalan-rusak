# Camera and location

## Camera and photo frame

Camera access requires a secure browser context (HTTPS in production; localhost is permitted for local development), a camera, and explicit user action. The form calls `navigator.mediaDevices.getUserMedia()` only after the user presses **Buka kamera**, first requesting an environment facing camera and then retrying with browser defaults. Permission denial, missing cameras, and unsupported APIs have separate guidance. Media tracks stop when the camera closes, a photo is captured, or the form unmounts.

Gallery upload is not provided. A captured frame is drawn to Canvas without cropping, scaled to at most 2000 pixels on its longest edge, then composited with a branded report label, the device's local clock time, and coordinates only when a location has been selected. The time is identified as device time and is not server verified. The final JPEG is previewed and the composited bytes, not the original camera frame, are uploaded. The server checks image signatures and dimensions; browser checks are not treated as authoritative.

Some older iOS browsers require HTTPS and may not expose camera constraints. Camera access may also fail when another application owns the device camera.

## Location

GPS is requested only when the user chooses **Gunakan lokasi perangkat**. The browser's coordinates and accuracy are shown to the user. Permission denial, unavailable service, and timeout do not prevent manual reporting.

Map selection uses a small provider boundary configured by `NEXT_PUBLIC_MAP_TILE_URL`, a `{z}/{x}/{y}` raster tile template. The default development tiles use OpenStreetMap and the map displays attribution. A production deployment should configure a provider with appropriate capacity and terms for its expected traffic. Tapping the map places or moves the marker. The initial map view is only a view center; it is not submitted as a location unless the user selects it.

The form also accepts latitude and longitude manually, plus an address, landmark, and administrative hierarchy. Province → Regency → District → Village lookups use the existing geographic tables. The server independently validates hierarchy and coordinate bounds. `LocationSource` uses the schema's `GPS`, `MAP`, `MANUAL`, or `GPS_AND_MAP` values; missing GPS never blocks submission.
