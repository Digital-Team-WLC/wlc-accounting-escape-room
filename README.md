# The Missing Balance

A West London College interactive-whiteboard escape room for AAT Level 2 Bookkeeping Controls. Teams reconcile fictional accounts, exchange supporting records, challenge decoys and submit a verified verdict.

## Run a match

1. Open the private teacher link and set or enter your four-digit teacher PIN.
2. Create a three-campus match for Hammersmith, Ealing and Southall, or a two-team match at one campus.
3. Open the same board link on every IWB. Use each displayed code to assign its team and desk in the teacher console.
4. Start the round. Assign the four roles shown under Team roles and rotate after the matching checkpoint.
5. Use the console to moderate the room, pause, send prompts, reveal the reconciliation and run another round.

## Development

Use Node.js 24 or later. Run npm ci, then npm run dev. The public frontend uses the WLC Supabase game function by default. For a local test server only, set VITE_GAME_API to its endpoint. GitHub Actions builds the site from main. The project repository's Pages source is GitHub Actions.

The Supabase project holds the case packs, scoring rules and room credentials. Teacher links are distributed privately. A board link grants lobby access for one room only and can require an optional room PIN.
