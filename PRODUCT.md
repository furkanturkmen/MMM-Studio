# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Households that run a MagicMirror² at home. The first household is a couple with a newborn (two parents and their baby), but MMM-Studio is meant for anyone who installs it from GitHub.

Two situations:
- **Passing the mirror**: someone walks by or stands in front of it for a few seconds and reads it from one to three metres away. They do not touch it.
- **Setting it up**: someone on the sofa with a phone picks the look, the layout and what goes in each slot, on the phone settings page (and the baby page from MMM-BabyMirror).

## Product Purpose

MMM-Studio is a layout and style engine for MagicMirror². It turns a pile of separate modules into one designed screen. You pick a look and what goes where, from your phone, and every module's data is drawn in that one look. It is a success when the mirror reads as one deliberate object in the room, not a dashboard of boxes, and when it can be read at a glance.

## Positioning

Other MagicMirror setups are a collection of modules, each in its own style. MMM-Studio draws other modules' data (weather, calendar, news, the baby's day plan, anything that speaks its data shapes) in its own widgets and its own style. A whole look changes with one tap on the phone.

## Operating Context

- The screen can be either:
  - **behind two-way mirror glass**: black is the mirror, only light parts shine through
  - **an ordinary screen or TV on the wall or a shelf**: the whole screen is visible
  
  Both must work. Styles that rely on a background (photo or colour) are for ordinary screens.
- Portrait and landscape, from a small monitor to a TV. The layout fills any screen without bars.
- What is on the screen is the household's choice: their routine (baby rhythm), the day (time, weather, agenda), atmosphere and family (photos, growth), and house information (homelab, music, news, sport). Any MagicMirror module can sit in a slot.
- It runs all day; a night mode dims it.

## Capabilities and Constraints

- Built-in widgets:
  - clock, spec line (header), footer, greeting
  - sun & day, weather, agenda
  - now playing, services, ticker
  - photo
  - the baby widgets: stats, day plan, next moments, growth, tips, milestones
- Any other MagicMirror module can sit in a slot. It is scaled to fit and labelled like the widgets.
- Presets: Couture, Acid, Signal, Editorial, Electric. Custom colours, fonts (display and label), weight, width, corners, grid and night mode.
- Visual styles: Poster, Nursery and Glass.
- Phone settings page: live preview and slot editor.
- Translated into English and Dutch, following MagicMirror's `language`.
- Constraints:
  - No network fonts at runtime; fonts are served locally.
  - Colours and fonts only as CSS variables.
  - The background is black by default.
  - Every list fits whole items: no half-cut rows.
- MagicMirror² runs it in a browser (Electron or a kiosk browser), often on low-power hardware such as a Raspberry Pi or an old Mac mini, so effects must stay cheap.

## Brand Commitments

- Name: MMM-Studio.
- Poster is the original design handoff (`design/handoff/`).
- Nursery comes from the household's own "Baby X" e-ink display.
- Glass comes from the household's own mock-up, which includes a living-room photo background.

## Evidence on Hand

- Real household data on the test mirror: the baby's day plan, growth, photos, and the household name. Demo data was added for testing and must not be presented as real.
- No users, testimonials or statistics beyond this household; none may be invented.

## Product Principles

1. **One object, not a dashboard.** The whole screen is one designed piece; modules lose their own styles inside it.
2. **Readable at a glance, from across the room.** The most important "now" and "next" come first and largest.
3. **The household decides what is on it.** Every style must hold any mix of widgets and modules, in any language, portrait or landscape.
4. **Change the look with one tap.** A style is a complete world, not a colour swap.
5. **Cheap to run.** It runs all day on modest hardware.

## Accessibility & Inclusion

Read from one to three metres: large type, contrast of at least 4.5:1 on the shown background, and meaning never carried by colour alone.
