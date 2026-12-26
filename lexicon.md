# Plain words to the words that steer an AI. Enhance reads this file.
# Use a term only when it changes what gets built; never add a feature that was not asked for.

## Web design
| plain words | term to write |
|---|---|
| make it move when I scroll | scroll-driven / scroll-scrubbed |
| button that pulls to the mouse | magnetic button |
| numbers that count up | count-up |
| slide to compare before and after | before/after drag (range input + clip-path) |
| pull the product apart into pieces | exploded view on scroll |
| grid of different sized boxes | bento grid |
| don't make people sick with motion | prefers-reduced-motion |
| grey boxes while loading / placeholder while content loads | skeleton screen |
| little pop-up message | toast |
| panel that slides up on phones | bottom sheet |
| two-colour photo look | gradient map / duotone |
| big clean poster style, strict grid | International Typographic Style (Swiss style) |
| title sits behind the person | headline behind the subject |
| one thing to look at first | single focal point |
| don't look AI-made | name what to ban |
| boxes in neat rows and columns / a grid of cards that lines up | CSS Grid (grid layout) |
| items side by side that wrap / line things up in one row | Flexbox (flexible box layout) |
| works on phone and desktop / fits any screen size | Responsive web design |
| different layout at a screen width / rules for small screens | Media query (breakpoint) |
| design for phones first / start with the small screen | Mobile-first |
| phone zooms the page wrong / phone scaling setting / looks tiny on phone | Viewport meta tag |
| gap between grid columns / space between cells | Gutter (grid gap) |
| what covers what / which box is on top | Stacking context (z-index) |
| carousel that stops on each slide / slides that lock in place | Scroll snap |
| what the eye sees first / what looks most important | Visual hierarchy |
| things that belong together look grouped / boxes grouping related items | Common region (visual grouping) |
| empty space around things / breathing room | White space (negative space) |
| how big the text steps are / a set of heading sizes | Type scale |
| how wide each line of text is / paragraph line length | Measure (line length) |
| space between lines of text / line spacing | Leading (line height) |
| space between letters / letter spacing | Tracking (letter spacing) |
| font that looks right at each size / fonts tuned for size | Optical sizing |
| text that grows with the window / font size follows screen width | Responsive typography (viewport units) |
| colour too light to read on its background / hard to read text colour | Contrast ratio |
| grey with a little colour in it / not pure grey | Tinted neutrals (tinted grays) |
| colours too bright or loud / how vivid the colours are | Colour saturation |
| status shown only by colour / red means error only | use of color (WCAG 1.4.1: never color alone) |
| colour code like #ff0000 / hex colour code | Hex colour code |
| pick colours that match each other / a colour scheme plan | Colour strategy (palette) |
| HTML tags with real meaning / proper buttons and headings | Semantic HTML |
| page regions for screen readers / main, nav and footer areas | Landmarks (landmark regions) |
| name for a button read aloud / label a button for screen readers | Accessible name |
| extra labels for screen readers / aria tags | ARIA (roles and labels) |
| outline when tabbing with a keyboard / keyboard highlight ring | :focus-visible (focus indicator) |
| tab through items in the right order / keyboard order | Keyboard focus (tab order) |
| button big enough to tap on a phone / tap area size | Touch target size (hit target) |
| works even if scripts fail / basic version first | Progressive enhancement |
| tabs to switch between views / row of tabs at the top | Tabs (tab bar) |
| box with a picture and text / product tile | Card (UI card) |
| section that opens and closes / FAQ expanders | Accordion |
| pop-up box over the page / overlay window | Modal (dialog) |
| hint that appears on hover / text bubble on hover | Tooltip |
| menu that drops down from a button / dropdown list | Dropdown menu |
| big first screen with headline and button / top banner of the site | Hero section |
| menu stays at the top while scrolling / stuck header | Sticky header (position: sticky) |
| three-line menu button on phones / burger menu | Hamburger menu (navigation drawer) |
| little icon in the browser tab | Favicon |
| picture that shows when I share the link / link preview card | Open Graph image (og:image) |
| component changes with the size of its box / not the screen size | Container query |
| text size grows smoothly between phone and desktop | Fluid type (clamp()) |
| follow the phone dark mode setting / automatic night theme | prefers-color-scheme |
| one place for colours and sizes / reuse the same values everywhere | design tokens (CSS custom properties) |
| picture fills the box without squashing / crop to fit | object-fit: cover |
| keep the same shape at any width / box ratio | aspect-ratio (CSS) |
| smaller picture for phones / right image size per screen | Responsive images (srcset, sizes) |
| smaller image files / modern picture format | WebP / AVIF |
| logo stays sharp at any size / drawing not pixels | SVG (vector graphic) |
| content hidden behind the notch or home bar | safe-area-inset (env()) |
| full screen height is wrong on phone / address bar covers the bottom | Dynamic viewport units (dvh) |
| text flashes or changes font while loading | font-display (swap) |
| one font file with every weight | Variable font |
| what shows when there is nothing yet / blank screen | Empty state |
| endless feed / loads more as I scroll | Infinite scrolling |
| show advanced options only when asked / less clutter at first | Progressive disclosure |
| tell them what is wrong in the form as they type / field errors | Inline validation |
| let the browser fill in name and card / autofill | autocomplete attribute |
| see-through background / cut-out image | transparent background (alpha channel) |
| cut the thing out of the photo / remove the background | background removal (cut-out) |
| hide parts of a layer without erasing them | layer mask (non-destructive) |
| turn a pixel logo into a sharp scalable one / trace it | image tracing (vectorisation) |
| make a small picture bigger without blur | upscaling (super-resolution) |
| smaller file but looks the same / compress the picture | lossy vs lossless compression |
| hidden location and camera info in photos | EXIF metadata (strip it) |
| colours look different on other screens | colour profile (sRGB / Display P3) |

## Research and fact-checking
| plain words | term to write |
|---|---|
| don't make things up | quote first, then answer |
| are you sure | confidence label |
| check it properly | adversarial verification |
| don't skip things silently | coverage count, NA_ markers |
| don't say it can't be done | prove the floor |
| make it way better | name the number and the proof |
| go to where it was first said / original source | primary source |
| check what other sites say about this source | lateral reading |
| confirm it from more than one kind of source | triangulation |
| only the winners are visible | survivorship bias |
| happen together but one may not cause the other | correlation is not causation |
| only finding what I hoped to find | confirmation bias |
| is the difference real or just luck | statistical significance |
| watch real people try to use it | usability testing |
| what are people really trying to get done | jobs to be done (JTBD) |
| compare against how it does now | baseline (before/after measure) |

## UI motion
| plain words | term to write |
|---|---|
| starts fast then slows to a stop / slows down at the end | ease-out |
| smooth change between two looks / animate from one state to another | CSS transition |
| several steps in one animation / multi-step motion | CSS keyframes (@keyframes) |
| how long it takes in milliseconds / speed of the animation | Duration (ms) |
| starts slow, then speeds up / slow start | ease-in (never on UI) |
| custom speed curve / bezier easing | cubic-bezier() easing curve |
| move without slowing the page / cheap movement | transform (translate, scale, rotate) |
| animate width or height and it jerks / page reflows while animating | layout (reflow): avoid animating size |
| run on the graphics chip / smooth GPU animation | compositor-only animation (transform, opacity) |
| hint the browser before an animation / will-change | will-change |
| choppy stutter / skipped frames | jank (dropped frames) |
| motion makes some users dizzy / motion sickness | vestibular (motion-sensitive) users |
| fade in and fade out / appear slowly | Fade in / fade out (opacity) |
| slide in from the side / come in sideways | Slide in |
| grow in from small / pop up | Scale in (pop in) |
| bouncy physical motion / springy feel | Spring animation |
| how bouncy a spring feels / bounce amount | Damping ratio |
| can change target mid-animation / don't lock while moving | Interruptibility |
| object sticks to finger exactly / follows the drag 1 to 1 | Direct manipulation (1:1 tracking) |
| keep moving after you let go / flick speed carries on | Momentum (velocity handoff) |
| stretch past edge then bounce back / bounce at list end | Rubber-banding |
| items appear one after another / cascade in a row / show up one after another | Stagger |
| several things moving in a planned order / coordinated sequence | Choreography (orchestration) |
| one item grows into the next screen / card that morphs | Shared element transition (morph) |
| list items slide to new spots when it changes / smooth reorder | Layout animation |
| button shrinks slightly when pressed / tap response | Press (tap) feedback |
| change colour when mouse goes over / hover colour change | Hover effect (hover-gated) |
| drag items into a new order / move list items | Drag to reorder |
| swipe a card away to close / flick to dismiss | Swipe to dismiss |
| things fade in as you scroll down / show up when you scroll | Scroll reveal |
| animation tied to scroll position / progress as you scroll | Scroll-driven animation |
| background moves slower than foreground when scrolling | Parallax |
| where it grows from / pivot point | transform-origin |
| card flips over in 3D / tilt in 3D depth | 3D flip (perspective) |
| reveal by cutting the edges open / wipe reveal | clip-path: inset() |
| animate something as it first appears / entrance without JavaScript | @starting-style |
| stay at the final frame after it ends / keep end state | animation-fill-mode |
| choppy frame-by-frame steps / sprite-style animation | Stepped animation (steps()) |
| animation when a key shortcut runs / typing triggers motion | Keyboard-initiated actions (no motion) |
| whole page morphs into the next one / animate between pages | View Transition API |
| run code when it comes into view / only when visible on screen | Intersection Observer |
| smooth animation loop in code / draw every frame | requestAnimationFrame |
| logos sliding by forever / endless ticker | Marquee (infinite ticker) |
| designer animation file / After Effects animation on the web | Lottie animation |
| wait before it starts / start a bit later | animation-delay |
| frosted glass / blur what is behind | backdrop-filter (blur) |

## Video editing
| plain words | term to write |
|---|---|
| sound starts before the picture / audio comes in early | J-cut (split edit) |
| sound carries on into the next shot / audio runs over the cut | L-cut (split edit) |
| jerky cut inside one shot / cut that jumps / video jumps mid sentence | jump cut |
| two shots joined on matching motion / match the cut on a shape | match cut |
| shot dropped in over the scene / insert a different shot | cutaway |
| back and forth between two scenes / parallel scenes cut together | cross-cutting |
| first messy version of the edit / early rough edit | rough cut |
| final locked edit / nothing changes after this | picture lock |
| move the cut point, same length / shift the edit between two clips | roll edit |
| shorten clip and close the gap / delete and the rest moves up | ripple edit (ripple trim) |
| same clip, different part shows / change which part of footage plays | slip edit |
| move a clip, neighbours adjust / slide clip between two others | slide edit |
| several cameras of one event / multi-camera shoot | multicam editing |
| small stand-in copy for smooth editing / lightweight copies of heavy files | proxy media (proxy editing) |
| make a clip slow or fast / change clip speed | retime (speed change) |
| freeze the picture / pause on one picture | freeze frame |
| smoother slow motion / no stutter in slow motion | optical flow |
| shaky handheld footage made steady / fix camera shake / video is shaky / shaky video | stabilization |
| one shot melts into the next / soft blend between clips | cross dissolve |
| picture fades to black / fade out at the end | fade in / fade out |
| how fast cuts follow each other / rhythm of the edit | pacing |
| music gets quieter under speech / lower music when talking / music too loud over voice | audio ducking |
| every clip at the same volume / even out loudness | loudness normalization (LUFS) |
| background hiss in a recording / clean up background noise | noise reduction |
| voice, music and effects blended / one final mixed sound | audio mix (mixdown) |
| subtitle file that plays separately / caption file to upload | SRT caption file |
| name bar on lower screen / title on screen bottom | lower third |
| keep text away from the edges / text safe margin | title safe / action safe area |
| remove green background / green screen removal | chroma key |
| cut out empty pauses automatically / remove silences / cut the silence out / remove the silent parts | silence removal |
| fix exposure and colour / make the picture look right | colour correction / colour grading |
| one look applied to all footage / colour preset file | LUT (look-up table) |
| flat grey camera footage / washed out camera picture | log footage (log profile) |
| colour too blue or orange / fix colour tint | white balance |
| shadows, midtones, highlights sliders / colour wheels | Lift/Gamma/Gain |
| graph showing if colour is too bright / colour meters | waveform / vectorscope |
| file type and the codec inside it / mp4 vs h264 | container / codec |
| file size and quality setting / data rate setting | bitrate |
| frames per second setting / how many frames each second | frame rate (fps) |
| widescreen vs phone vertical shape / 9:16 video | aspect ratio |
| first seconds that stop people scrolling / opening grab | Hook (first 3 seconds) |
| extra shots over the talking / footage to cover the voice | B-roll |
| the person talking to camera footage | A-roll (talking head) |
| slow zoom and pan on a still photo | Ken Burns effect |
| speed up then slow down inside one clip | speed ramp |
| words burned into the picture / captions always on | open (burned-in) captions |
| captions that light up word by word / karaoke words | karaoke-style captions |
| small video in the corner / face cam on top | picture-in-picture (PiP) |
| two videos side by side or stacked | split screen |
| record my screen | screencast |
| change the file format without losing quality / no re-encode | stream copy (remux, -c copy) |
| shrink a video file without it looking bad | re-encode with CRF (H.264) |
| video waits to load all before playing online | faststart (-movflags +faststart) |

## Code and debugging
| plain words | term to write |
|---|---|
| clean up messy code / tidy code without changing it | Refactoring |
| shortcuts that cost us later / messy code that slows us down | Technical debt |
| check old features still work / check nothing broke / it broke something that worked | Regression test |
| test each function by itself / test one small piece alone | Unit test |
| test the app like a user / click through the whole app | End-to-end test |
| fake the outside service for tests / pretend database for tests | Test double (mock, stub, fake) |
| tests that randomly fail / sometimes pass sometimes fail | Flaky test |
| how much code the tests reach / percent of code tested | Code coverage |
| merge code often and auto-test it / auto test every change | Continuous integration (CI) |
| ship every change toward live / always ready to release | Continuous delivery |
| automatic path from code to live / build test release chain | Deployment pipeline |
| go back to the last good version / undo a bad release / undo the last deploy | Rollback |
| two copies, switch over / zero downtime switch | Blue-green deployment |
| release to a few users first / small test group first | Canary release |
| turn a feature on or off / hidden on-off switch | Feature toggle (feature flag) |
| bug from things running at once / timing bug / happens when things run at once / two people click at once | Race condition |
| list of calls leading to the crash / where the error came from | Call stack (stack trace) |
| program threw an error nobody caught | Exception |
| code that waits for the server / runs out of order | Asynchronous code / callback function |
| load only the code a page needs | Code splitting |
| shrink JS or CSS files / strip spaces from code | Minification |
| load images only when visible | Lazy loading |
| files copied near visitors / content delivery network | CDN (content delivery network) |
| file that stops the page showing / blocking script | Render-blocking resource |
| how long until the server first answers / server response time | Time to First Byte (TTFB) |
| time until biggest thing shows / main image load time | Largest Contentful Paint (LCP) |
| page jumps around while loading | Cumulative Layout Shift (CLS) |
| lag between click and response | Interaction to Next Paint (INP) |
| the three Google speed scores | Core Web Vitals |
| undo a commit safely / reverse a commit | git revert |
| put unfinished changes aside / shelve my work for now | git stash |
| replay commits onto newer main / rewrite history onto new base | git rebase |
| copy one commit to another branch | git cherry-pick |
| find the commit that broke it | git bisect |
| two people changed the same line / clash when merging | Merge conflict |
| old commit, not on any branch | Detached HEAD |
| ask someone to review my changes | Pull request (merge request) |
| the server copy of the repo | Remote (origin) |
| changes staged for the next commit | Index (staging area) |
| named marker for a release | Tag |
| settings and keys kept outside the code | Environment variables (.env) |
| point my domain at the site / connect a web address | DNS records (A / CNAME) |
| www or other name that points to my host | CNAME record |
| new domain not working yet / waiting for the change to spread | DNS propagation (TTL) |
| padlock certificate that renews itself / free https | Let's Encrypt (ACME) |
| test link before it goes live / copy of the site for checking | preview deployment (staging) |
| site made of ready files, no server | static site generation (SSG) |
| page built on the server so Google sees it | server-side rendering (SSR) |
| small bit of server code with no server to run | serverless function (edge function) |
| old version still shows after update / visitors see the old file | cache busting (Cache-Control) |
| server in front that passes requests to my app | reverse proxy |
| site shows bad gateway | 502 Bad Gateway |
| tell me if my site goes down | uptime monitoring (health check) |
| run it in a box that works the same anywhere | container (Docker image) |
| change the database shape safely | database migration |
| wait until they stop typing before searching | debounce |
| run it at most once every so often | throttle |
| try again, waiting longer each time | exponential backoff (with jitter) |
| doing it twice does no harm / safe to run again | idempotent |
| app gets slower the longer it runs / memory keeps growing | memory leak |
| two things waiting on each other forever / frozen | deadlock |
| server keeps pushing new lines to the page | server-sent events (SSE) |
| version numbers that say if it breaks things | semantic versioning (SemVer) |
| file that pins exact package versions | lockfile (package-lock.json) |
| files git should never save | .gitignore |
| second folder for another branch / work on two branches at once | git worktree |
| get back a commit I lost | git reflog |
| force push without wiping someone else | git push --force-with-lease |
| combine my commits into one when merging | squash merge |
| Mac runs my script on a schedule or at login / start by itself | LaunchAgent (launchd plist) |
| restart it if it dies | KeepAlive (launchd) |
| run at a set time on the Mac / every morning | StartCalendarInterval (launchd) |
| run again when a file or folder changes | WatchPaths (launchd) |
| control Mac apps by script / click things automatically | AppleScript (osascript) |
| one-tap Mac or iPhone automation | Shortcuts (Apple) |
| Mac blocks my script from clicking or typing | Accessibility permission (TCC) |
| script cannot read my files on Mac | Full Disk Access |
| Mac says the app cannot be verified | Gatekeeper (notarization, quarantine) |
| keep the Mac awake while it runs | caffeinate |
| install Mac tools from the terminal | Homebrew (formula / cask) |
| first line that says which program runs the script | shebang (#!) |
| number that says if the script failed | exit code (exit status) |
| script works by hand but not on a schedule / command not found when automated | PATH (environment of the job) |
| keep it running after I close the terminal | tmux session |
| saved copy I can roll the database back to | backup and point-in-time recovery |
| auto test and deploy from GitHub | GitHub Actions workflow |
| push to deploy a static site free | GitHub Pages |
| two-way live connection to the browser | WebSocket |
| load a long list in chunks | pagination (cursor) |

## Security
| plain words | term to write |
|---|---|
| script injected into my page / someone runs a script on my page | Cross-site scripting (XSS) |
| trick a logged-in user into a fake action / fake request from another site | Cross-site request forgery (CSRF) |
| someone types SQL into a box | SQL injection |
| database queries with placeholders / stop SQL hacks | Parameterized query (prepared statement) |
| check and clean what users type / reject bad input | Input validation |
| escape text before showing it / clean text so it cannot run | Output encoding / sanitization |
| block scripts from unknown sites / only my domain loads scripts | Content Security Policy (CSP) |
| let only my site read my API / other websites reading my data | CORS (cross-origin resource sharing) |
| check an outside file was not changed | Subresource integrity (SRI) |
| store passwords safely / scramble passwords before saving | Password hashing (bcrypt, Argon2) |
| random text added before hashing | Salt |
| passwords hard-coded in the code / keys stored in the repo | Secrets management (hard-coded secrets) |
| second code to log in / two-step login | Multi-factor authentication (MFA) |
| someone steals a logged-in session | Session hijacking |
| log in with Google or Apple / single sign-on | Federated identity (single sign-on) |
| log in via another site's button | OAuth |
| login token carrying signed user data | JSON Web Token (JWT) |
| cookie scripts cannot read / cookie flags | HttpOnly / Secure / SameSite cookie attributes |
| someone sits between user and server | Man-in-the-middle attack (MitM) |
| https certificate and padlock | TLS (Transport Layer Security) |
| prove a file came from me | Digital signature |
| one-time random value / copied request reused | Nonce / replay attack |
| encrypt data stored and sent | Encryption at rest / in transit |
| give each account minimum access | Principle of least privilege |
| site flooded and goes down | Denial of service (DoS / DDoS) |
| limit requests per user / stop too many requests / spamming my api | Rate limiting |
| trick a person into giving passwords / fake email to steal logins | Phishing / social engineering |
| invisible button over a page | Clickjacking |
| user types ../ to read files | Path traversal |
| user input runs a system command | Command injection |
| link that forwards to a malicious site | Open redirect |
| change the ID in a link | Insecure direct object reference (IDOR) |
| users see pages they should not | Broken access control |
| debug mode left on live / default settings left open | Security misconfiguration |
| old libraries with known holes / supply chain attack | Software supply chain failure (OWASP A03:2025) |
| tampered update / package or data changed without a check | Software or data integrity failure (OWASP A08:2025) |
| try thousands of passwords automatically / reuse leaked logins | Brute-force attack / credential stuffing |
| server tricked into fetching internal addresses | Server-side request forgery (SSRF) |
| hidden instructions in a page trick the AI | prompt injection |
| login without a password / use Face ID to sign in | Passkeys (WebAuthn) |
| each user can only see their own database rows | Row Level Security (RLS) |
| stop bots filling my form | CAPTCHA (Turnstile) |

## Payments
| plain words | term to write |
|---|---|
| hosted pay page / payment page sent to customer | Checkout Session |
| charge them now / take the money right away | Payment Intent |
| save their card without charging / keep card for later | Setup Intent |
| hold money now, take it later / reserve amount until delivery | Manual capture (place a hold on a payment method) |
| extra bank check on the card / bank confirmation popup | 3D Secure |
| block risky card payments automatically / fraud filter | Radar |
| give money back to the buyer / pay them back / wants their money back / wants his money back / wants a refund | Refund |
| give back part of the money / refund part of an order | Partial refund |
| bank takes money back / card company reverses charge | Dispute (chargeback) |
| charge every month on its own / recurring plan payments / charge them monthly / bill every month | Subscription |
| free days before the first charge / free week to try it | Free trial (trial period) |
| charge only the difference / prorated amount | Proration |
| customer changes or cancels own plan / self-service page | Customer portal |
| percent-off or fixed discount on orders / permanent discount | Coupon |
| bill the customer emails to pay / pay-by-invoice | Invoice |
| retry failed recurring charge later / try card again automatically | Dunning (Smart Retries) |
| public key safe in site code / key for the browser | Publishable key |
| private key kept on the server / secret key | Secret key |
| Stripe pings my server on events / event notification URL | Webhook endpoint |
| check ping really came from Stripe / notification signature check | Webhook signing secret |
| stop a retried request charging twice / safe retry key / charge people twice / charged two times | Idempotency key |
| each seller has own Stripe account / marketplace seller account | Connected account (Stripe Connect) |
| money Stripe sends to my bank / when I get paid out | Payout |
| shareable link that takes payment / pay link with no website | Payment Link |
| where the payment stands / payment progress | payment_status |
| coins that actually arrived / amount really paid | actually_paid |
| server ping when crypto status changes / crypto notification URL | IPN callback (ipn_callback_url) |
| check a crypto notice is genuine / IPN signing key | IPN Secret |
| customer sent only part of the amount / short crypto payment | partially_paid |
| second payment for rest of order / pay balance in another payment | purchase_id |
| test with fake money before going live / test environment | Sandbox |
| send coins to many wallets at once / bulk crypto payouts | Mass payout |
| processor keeps the coins for me / holds my balance | Custody |
| automatically swap coins into another coin / auto convert | Conversion |
| hand over the product only after the money arrives | fulfillment (on checkout.session.completed) |
| fake card numbers to try it / try payments without real money | test mode (test cards) |
| who handles sales tax and is the legal seller | Merchant of Record |
| add the right tax at checkout | Stripe Tax |
| text that shows on their bank statement | statement descriptor |
| pay for how much they use | usage-based billing |
| my cut of each sale between others | application fee (Connect) |
| coin that stays at one dollar | stablecoin (USDT, USDC) |
| sent on the wrong chain / which version of the coin | network (ERC-20, TRC-20) |
| fee to send crypto | network (gas) fee |
| how many blocks until the crypto payment counts | block confirmations |
| the secret words that unlock the wallet | seed phrase (recovery phrase) |
| address to receive crypto / needs a tag or memo too | deposit address (memo / destination tag) |
| bank pulls the money from the account automatically / direct bank pull | Direct debit |
| rules for handling card numbers safely | PCI DSS |
| company that moves card payments to the bank / card processor | Payment processor |
| stand-in code instead of the real card number | Tokenization |

## Data and analytics
| plain words | term to write |
|---|---|
| counting a sign-up as a win / tracked goal | Key event (GA4 name for a conversion) |
| any click or page view / what a visitor does | Event |
| extra detail attached to an event / event details | Event parameter |
| a custom action I define myself | Custom event |
| visit where someone really engaged / a real visit | Engaged session |
| people who leave right away / single page visits | Bounce rate |
| time a page is actually in focus | Average engagement time |
| where people leave my site / last page | Exit rate |
| first page of a visit / where people land | Landing page |
| which site or ad sent the visit | Source / medium |
| traffic group like Organic, Paid, Direct | Channel (default channel group) |
| link with tags on it to track a campaign / campaign tags | UTM parameters (UTM tag) |
| builder that makes tagged campaign links / link maker | URL builder |
| visits with no traceable source | Direct traffic |
| free search or social traffic, not paid | Organic traffic |
| costs from outside ad platforms into analytics | Data import |
| browser cookie that recognises a returning visitor | Client ID |
| my own ID for one person across devices / logged-in ID | User ID |
| group of people who started in the same week | Cohort analysis |
| saved group of users matching rules / remarketing list | Audience |
| filtered slice of traffic for a report | Segment |
| my own text field added to data / extra label | Custom dimension |
| my own number field added to events | Custom metric |
| category like city or device / report row | Dimension |
| number like sessions or revenue | Metric |
| automated visits that inflate counts / fake traffic | Bot traffic |
| tags that adjust when cookies are refused | Consent Mode |
| structured page data passed to tag manager | Data layer |
| keep one visitor counted across two domains | Cross-domain tracking |
| live view to check events are arriving / test tracking | DebugView (Debug View) |
| raw event export into a data warehouse | BigQuery export |
| how long detailed event data is kept | Data retention |
| steps people take and where they drop off | Funnel |
| credit for a sale split across ad touches | Attribution model |
| how far back a touch still counts | Attribution window (lookback window) |
| machine-learning credit split across touches / data-driven credit | Data-driven attribution |
| remove repeat rows / merge duplicates | Data deduplication (record linkage) |
| fix messy, wrong or missing values in a list | Data cleansing |
| pull data off web pages automatically | Web scraping |
| summary table that groups and totals rows | Pivot table |
| move data in, reshape it, store it | Extract, transform, load (ETL) |

## Copywriting
| plain words | term to write |
|---|---|
| main text, not headlines | Body copy |
| small headers that break up text | Subheads |
| words that tell people what to do next / button text | Call to action (CTA) |
| proof that backs a claim / statistics as evidence | Proof point |
| what the product does for the customer | Benefits |
| the concrete qualities of the product | Features |
| short fixed slogan next to a logo | Tagline |
| the promise made in exchange for a reply | Offer |
| document setting goals and audience for a piece | Copy brief |
| big idea behind a campaign | Concept |
| short before-and-after customer story | Case study |
| paid ad styled like an article | Advertorial |
| offer shown at checkout / tick box add-on before paying | order bump |
| add-on right after buying / offer after they paid | post-purchase upsell |
| sales made after the first purchase | Back-end sale |
| best-performing ad kept as benchmark | Control |
| deep emotion or need that drives the buyer | Core desire |
| follow-up emails sent automatically | Autoresponder |
| top of the page visible before scrolling | Above the fold |
| brand's unique spot in customers' minds | Positioning |
| the most-read element at the top of the piece | Headline |
| what makes mine different from the others / why me | unique selling proposition (USP) |
| attention, interest, desire, action order | AIDA |
| others already use it / reviews and numbers as proof | social proof |
| only a few left or ends soon | scarcity / urgency (only if true) |
| tiny helper words by buttons and fields | microcopy |
| write so a child could read it / simple words | plain language |
| copy that asks for an action right now / copy that sells directly | Direct response marketing |
| how easy the text is to read, as a score | Flesch reading ease |
| the fixed way the brand talks / house writing rules | Style guide |

## SEO and marketing
| plain words | term to write |
|---|---|
| headline Google shows in results | Title link |
| short summary under a search result / page description | Meta description |
| text that describes an image | Alt text |
| tag saying which copy is the main one | Canonical tag (rel="canonical") |
| page moved for good / permanent redirect | 301 redirect |
| temporary forwarding / moved for now | 302 redirect |
| page that no longer exists / error page | 404 error |
| file listing my pages for Google | Sitemap |
| bot that scans the web / Google's scanner | Crawler |
| pages Google has stored and can show | Index (indexability) |
| how many pages Google will crawl | Crawl budget |
| link that tells Google not to vouch for it | Nofollow |
| the clickable words of a link | Anchor text |
| links from other sites to mine | Backlinks |
| writing posts for other people's sites | Guest blogging |
| getting other sites to link to me | Link building |
| sites built only to link to each other | Link farm |
| several of my pages fighting for one search | Keyword cannibalization |
| stuffing a page with repeated keywords | Keyword stuffing |
| long, specific, low-volume search phrase | Long-tail keyword |
| how hard it is to rank for a word | Keyword difficulty |
| search meant for one brand's site | Navigational query |
| map listings for local searches | Local pack |
| business name, address and phone on other sites | Local citation (NAP) |
| Google ranks the phone version first | Mobile-first indexing |
| page versions for other languages or countries | hreflang |
| code that describes page content to Google | Structured data (JSON-LD) |
| listings with stars, prices or recipe details | Rich results |
| trail showing where a page sits on the site | Breadcrumbs |
| Google's free tool for search performance | Google Search Console |
| penalty issued by a Google reviewer | Manual action |
| rival attacking my rankings | Negative SEO |
| page with no links pointing to it | Orphan page |
| pop-up page covering the content / full-screen ad | Interstitial |
| same text at several web addresses | Duplicate content |
| connected group of articles on one topic | Content hub |
| flagship articles I most want to rank | Cornerstone content |
| topics competitors cover and I don't | Content gap analysis |
| emailing people to pitch my content | Email outreach |
| try two versions and keep the winner | A/B testing |
| share of visitors who buy or sign up | conversion rate |
| ask AI chatbots to mention me / show up in AI answers | AI Overviews / AI Mode (normal SEO applies) |

## Prompting and agents
| plain words | term to write |
|---|---|
| make it prove it works / check its own work | verification step (a check it runs before it stops) |
| tell it what it can't see / give it the missing background | explicit context (what the model cannot see) |
| make a rule always happen / rules it can never break | hook (enforced step that runs every time) |
| stop it finishing until tests pass | Stop hook (exit code 2 blocks the stop) |
| asked nicely vs forced every time / soft rule vs hard rule | deterministic vs non-deterministic instruction |
| standing project notes read every session | CLAUDE.md (project instruction file) |
| helper with its own clean window / separate helper for a side task | subagent (specialist with its own context window) |
| helper that knows the whole chat | fork (subagent that copies the current conversation) |
| several helpers working at the same time | fan-out (many parallel subagents) |
| script that runs many helpers | dynamic workflow (script Claude writes to orchestrate subagents) |
| plan first then wait for my ok | plan approval step (approve the plan before it runs) |
| ask me questions before you start | interview-first prompt (Claude asks questions before working) |
| say what done looks like | success criteria |
| give it a sample answer to copy | few-shot prompting / multishot prompting |
| give it a role up front | system prompt (role and standing rules) |
| wrap parts in labels | XML tags (instructions, context, input tags) |
| explain the reason behind a rule | context and motivation in the prompt |
| chat too long and it forgets | context window (token limit the model can see) |
| chat gets summarised when full | compaction (summary replaces old history) |
| notes it keeps outside the chat | structured note-taking (agentic memory) |
| stop it making up facts / confident wrong answers | hallucination (plausible but false output) |
| randomness dial / creativity setting | temperature |
| make it think step by step / let it think before answering | adaptive thinking (chain-of-thought if thinking is off) |
| ask several times, keep common answer | self-consistency |
| have AI write the prompt | meta prompting |
| break a big job into steps | prompt chaining |
| search first then answer from results | retrieval augmented generation (RAG) |
| think, use a tool, think again | ReAct (reasoning and acting) |
| reuse the same long instructions cheaply | prompt caching (reusable text first) |
| check the file before answering | investigate before answering (grounding in files it opened) |
| stop it inventing extra files or layers | anti-overengineering instruction (keep solutions minimal) |
| stop it faking a pass on tests | test-gaming guard (general solution, no hardcoded results) |
| confirm before it deletes or force-pushes | reversibility rule (confirm before risky actions) |
| run tool calls at once | parallel tool calls |
| how hard it should think / thinking level | effort level (low to max) |
| tell what to do instead | positive instruction (say what to do, not what to avoid) |
| notes file it writes for itself | auto memory (MEMORY.md, first 200 lines load) |
| rules only for one folder | scoped rules (.claude/rules/) |
| hand off work on its own | automatic delegation (description says use proactively) |
| look up just the bit it needs | agentic search (just-in-time context) |
| saved how-to it loads when needed / reusable instructions | Agent Skill (SKILL.md) |
| plug an outside tool or app into the agent | MCP server (Model Context Protocol) |
| run it from a script with no window | headless mode (claude -p) |
| go back to before it changed things | checkpoint rewind (/rewind) |
| let it run freely but boxed in | sandboxing |
| what it may do without asking | permission mode (allow / deny rules) |
| separate copy of the code for each agent | worktree isolation |
| keeps repeating until the goal is met | /goal (completion condition) |
| agents that message each other | agent teams |
| a second model that tries to break the answer | fresh-context reviewer subagent |
| force the answer into a fixed format / machine readable | structured output (JSON schema) |
| test the prompt on many examples and score it | evals |
| another model scores the answers | LLM-as-judge (LLM-based grading) |
