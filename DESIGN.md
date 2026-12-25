# Flukeline design notes

A fluke is a lucky win. It is also a whale's tail. So luck is a sea.

- **Sea = what luck alone makes. Orange = one strategy** (the visitor's, or the demo's winner). Those two colours mean that everywhere and nothing else.
- **The waterline is the luck line:** the best result you'd expect from N strategies with no edge. Try more versions and the water rises. Above it by enough is evidence. Under it, luck explains it.
- 3D is for two moments only: the front page, where 1,000 random strategies are the surface of the sea and one lifts out, then falls on new data; and the verdict, where the visitor's marker stands in water whose level is set by the number of versions tried.
- 3D loads after the page works. No WebGL means a flat drawing of the same data. Reduced motion means jump to the end state.
- Big flat fields of colour and white space. No card walls. No green for profit or red for loss: the site has no opinion on profit.
- Colour never carries meaning alone. Verdicts are words first.
- Motion answers an action. No scroll reveals, idle loops or hover lifts.
- Charts are inline SVG, labelled in place, with a text equivalent.
- Tokens live in `src/ui/tokens.css`. No new hex values in components.
- Voice: casual, direct, short. Sentence case. No em dashes, hype, emoji, uppercase eyebrows or arrow suffixes.
- Never "proven", never "will make money", never "buy" or "sell". Simulated data is always labelled.
- Quality floor: 360px to desktop with no sideways scroll, 200% text, 44px targets, visible focus, 4.5:1 text contrast measured on rendered pixels, keyboard for everything.
