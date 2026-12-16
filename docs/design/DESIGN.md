---
name: Vibery
description: The web app store for makers. What you bake is App to you.
colors:
  meringue: "#FAF5EC"
  latte: "#E8DCCB"
  macaron-pink: "#F9D7DF"
  chocolate: "#2A1712"
  cocoa: "#6B4A45"
  plum: "#6D3FC4"
  plum-deep: "#5A31A8"
  plum-tint: "#EDE6FA"
  lemon: "#F5E663"
  lemon-deep: "#E6D23A"
  sugar: "#FFFFFF"
  raspberry-error: "#A3123A"
typography:
  display-latin:
    fontFamily: "Bricolage Grotesque, system-ui, sans-serif"
    fontSize: "clamp(3rem, 7vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: "-0.03em"
  display-hebrew:
    fontFamily: "Rubik, sans-serif"
    fontSize: "clamp(2.75rem, 6.5vw, 5.5rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Bricolage Grotesque, Rubik, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque, Rubik, sans-serif"
    fontSize: "1.3125rem"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Bricolage Grotesque, Rubik, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  body-hebrew:
    fontFamily: "Rubik, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Bricolage Grotesque, Rubik, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "10px"
  md: "16px"
  lg: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  xxl: "72px"
components:
  button-primary:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.sugar}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.plum-deep}"
  button-secondary:
    backgroundColor: "{colors.sugar}"
    textColor: "{colors.chocolate}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  app-card:
    backgroundColor: "{colors.sugar}"
    textColor: "{colors.chocolate}"
    rounded: "{rounded.md}"
    padding: "18px"
  chip:
    backgroundColor: "{colors.sugar}"
    textColor: "{colors.chocolate}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  chip-selected:
    backgroundColor: "{colors.chocolate}"
    textColor: "{colors.sugar}"
  input:
    backgroundColor: "{colors.sugar}"
    textColor: "{colors.chocolate}"
    rounded: "{rounded.sm}"
    padding: "12px 14px"
    height: "48px"
---

# Design System: Vibery

## Overview

**Creative North Star: "The patisserie window at golden hour."**

Vibery is a Parisian patisserie for web apps. The street side is a vitrine: a warm meringue counter with macaron-pink touches, apps laid out like pastries on a shelf, each one tempting you to step in. Behind the counter is the oven, and the home page starts there: an oven door opens, real flames in ember, pink and lemon, and the visitor dives through the heat into a tunnel of real app cards until they land on the shelf. That is the one big moment. Everything after it is calm, quick and easy to shop.

The mood is playful but in control. Meringue is the ground, calm and neutral. Macaron pink is a touch, not a wash: it appears on a few warm surfaces (empty states, tips, the oven trim). Chocolate holds all the text. Plum is the one color that means "do something". Lemon is the sprinkle: a highlight, used rarely.

The product is bilingual. English is the default and Hebrew is a full citizen, right to left, with its own display face. Neither language is a translation sitting in the other's layout.

**Key Characteristics:**
- Meringue ground with chocolate text, plum actions, lemon highlights and small macaron-pink touches.
- Chunky, characterful grotesque for Latin display; a heavy, tight Rubik for Hebrew display, so both scripts speak in one voice.
- One authored motion moment (the oven hero); everything else moves only on response.
- Apps are the heroes of every screen; chrome stays quiet.
- Copy speaks bakery lightly: "Fresh out of the oven", "Baked by", never every sentence.

## Colors

A sweet, saturated vitrine held together by dark chocolate.

### Primary
- **Plum** (#6D3FC4): every primary action (Open, Publish, Sign in), links, focus rings, selected states. On pink and white it passes 4.5:1 with white or chocolate text around it. Hover and pressed use **Plum Deep** (#5A31A8). **Plum Tint** (#EDE6FA) is the hover wash for secondary rows and the selected-filter background in lists.

### Secondary
- **Lemon** (#F5E663): highlights only: the "App" in the tagline, the "Fresh" badge on new apps, the star fill in ratings, the search caret. **Lemon Deep** (#E6D23A) where lemon sits on white and needs edge. Lemon never carries text on its own except chocolate text inside a badge.

### Neutral
- **Meringue** (#FAF5EC): page ground everywhere.
- **Sugar** (#FFFFFF): cards, sheets, the form surface, sticky header, inputs.
- **Latte** (#E8DCCB): borders and dividers.
- **Macaron Pink** (#F9D7DF): accent surfaces only: empty states, tips, oven trim, the occasional highlight panel. Under 10% of a screen (Karin found a full pink ground too feminine).
- **Chocolate** (#2A1712): all body and heading text, the selected chip, the footer ground.
- **Cocoa** (#6B4A45): secondary text, metadata, placeholder text (passes 4.5:1 on meringue, sugar and pink).
- **Raspberry** (#A3123A): errors and destructive actions only, always with an icon and words.

### Named Rules
**The One Plum Rule.** Plum means "act". If it isn't clickable, it isn't plum.
**The Sprinkle Rule.** Lemon covers under 5% of any screen. Its rarity is the delight.
**No Gray Rule.** There is no gray in Vibery. Secondary text is Cocoa, borders are Latte.
**The Pink Touch Rule.** Macaron pink is a touch, never the ground.

## Typography

**Latin Display & UI:** Bricolage Grotesque (variable: weight 400–800, optical size, width), fallback system-ui.
**Hebrew Display & Headings:** Rubik 800 (display) and 700–800 (h1/h2), tracking -0.02em.
**Hebrew Body & UI:** Rubik (400/500/600/700).

**Character:** Bricolage brings a quirky, hand-cut confidence that reads "made by a person"; heavy Rubik answers it in Hebrew with the same weight and tight set, so "וייברי" and the "Vibery" wordmark read as one family (round 4: Varela Round's light weight made the Hebrew pages look like a different site). Rubik is also the steady Hebrew workhorse for anything longer than a line.

### Hierarchy
- **Display** (Latin 800, clamp(3rem, 7vw, 6rem), 0.95; Hebrew Rubik 800, clamp(2.75rem, 6.5vw, 5.5rem), 1.0, -0.02em): home hero and the store name only.
- **Headline** (800, 2rem, 1.1, -0.02em): page titles and section titles (Browse, an app's name on its page, My area, shelf titles).
- **Title** (600, 1.3125rem, 1.2): app names on cards, section titles.
- **Body** (400, 1rem, 1.55 Latin / 1.6 Hebrew): descriptions and reviews, max 68ch.
- **Label** (600, 0.8125rem, 1.3): metadata, chips, form labels. Sentence case, never all caps (Hebrew has no case; Latin follows suit).

### Named Rules
**The Script Pair Rule.** Every text style defines both a Latin and a Hebrew face. Mixed content uses `dir="auto"` and the font stack lists both, so a Hebrew name inside an English page still gets Rubik. An app card follows its listing's own language: a Hebrew listing on an English page is a right-to-left card.
**The Highlighter Rule.** The tagline's key word wears the lemon mark in both languages: "App" in English, "בתנור" in Hebrew (hero, footer, share images).
**No Kicker Rule.** No small label above headings. The heading speaks alone.

## Layout

A 12-column fluid grid, max content width 1200px, 24px gutters, 24px page margin on phones and 40px from 900px up. Spacing follows the 4px-based scale (4, 8, 16, 24, 40, 72). Sections separate with 72px; grouped items sit 8–16px apart. App shelves are a responsive grid: 1 column under 560px, 2 to 900px, 3 to 1200px, 4 above. The app page is a two-column layout on desktop (screenshots and description at the start, the "buy box" with Open, price, rating and usage at the end, sticky), collapsing to one column with the Open button pinned to the bottom of the screen on phones. All layout uses logical properties so the whole page mirrors for Hebrew; only screenshots, code and URLs keep their own direction.

## Elevation & Depth

Mostly flat and tonal: depth comes from layering Sugar cards on the Meringue ground. Shadows are reserved for things that lift on interaction.

### Shadow Vocabulary
- **Lift** (`box-shadow: 0 8px 24px -8px rgba(42, 23, 18, 0.25)`): app card and every button on hover/focus (with a 2px upward move), the sticky buy box.
- **Pop** (`box-shadow: 0 16px 40px -12px rgba(42, 23, 18, 0.35)`): menus and the search suggestions panel.

### Named Rules
**Flat At Rest.** Nothing has a shadow until it is touched or floats above content.

## Shapes

Soft and round, like a macaron shell: 10px on inputs and small wells, 16px on cards and screenshots, 24px on large panels, pill for buttons and chips. App icons are 22% rounded squares (iOS-like proportion) so builders' icons look at home. Borders are 1px Latte; no one-sided borders.

## Components

### Buttons
- **Shape:** pill (999px), height 44px minimum.
- **Primary:** Plum with white label, 600 weight. Hover Plum Deep plus the Lift (2px up, Lift shadow, any icon nudged towards the reading end); focus 2px Plum ring offset 3px from a Sugar gap; pressed scales to 0.98.
- **Secondary:** Sugar with chocolate label and 1px Latte border. Hover Plum Tint plus the Lift.
- **Lemon:** on chocolate bands only ("Bake an app" in the end band): Lemon with chocolate label, 700 weight, 52px tall. Hover Lemon Deep plus the Lift.

### Text links
- Plum, no underline at rest; on hover an underline grows from the reading edge (left in English, right in Hebrew). At least 24px tall as a target.

### End band (every page)
- The last section of a page is the same band everywhere: chocolate, 24px radius, a display-weight title, one line, and the lemon "Bake an app" pill. No pink bands.

### Wordmark
- "Vibery" in Bricolage 800, always left to right. On hover the "y" tips like a spoon and a lemon mark slides in under the word.
- **Destructive:** Raspberry outline, raspberry label, icon required.

### Chips (filters, categories, tags)
- **Style:** white pill, chocolate label, 1px Latte border.
- **Selected:** chocolate fill, Sugar label, a small check icon. Hover deepens to Cocoa.

### App Card (signature)
- Sugar surface, 16px radius, 18px padding, 1px Latte border, Lift shadow on hover with a 2px upward move.
- Contents in order: icon (56px), name (Title), tagline (2 lines max, Cocoa), meta row (lemon star + rating, usage like "500+ uses", category, price), "Baked by <builder>".
- On click its icon and name morph into the app page's header (a cross-document View Transition; reduced motion gets a plain navigation).
- New apps (under 14 days) carry a lemon **Fresh** badge with chocolate text.
- Whole card is one link to the app page; the Open action lives on the app page, not the card.

### Inputs / Fields
- **Style:** Sugar background, 1px Latte border, 10px radius, 48px height, label above in Label style.
- **Focus:** border becomes Plum, plus the 2px Plum focus ring.
- **Error:** Raspberry border, raspberry message under the field naming the problem and the fix.
- **Image upload:** a dashed Latte well with a drawn icon, shows thumbnails with a remove button each.

### Navigation
- A "Skip to content" link is the first tab stop on every page.
- Sticky header on Sugar: wordmark at the start, search in the middle (expands on phones), language switch (EN / עב) and "Bake an app" primary button at the end; avatar menu when signed in.
- Footer on Chocolate with Sugar text: categories, about, terms, privacy, report content.

### Oven Hero (signature, home page only)
- Built in Three.js from a Blender oven model: the door opens on scroll and the fire rises; the camera dives in through the door, and inside the cavity its lining dissolves into the tunnel's fire walls, so the visitor flies into the oven's own flames.
- The tunnel keeps the spike's structure (flowing fbm fire walls, spiralling cards, a slow camera roll, a glowing exit) in the oven's palette: Chocolate in the gaps, ember orange, the flames' pink, Macaron Pink and Lemon highlights, Plum only as a thin seam. Vivid, never muddy.
- The tunnel cards are the real App Card: Sugar, Latte hairline, 16px radius, the app's real icon, name, the lemon Fresh badge where it applies, tagline, meta row and "Baked by", each in its listing's direction.
- A caption ("Fresh apps, baked by people like you") passes mid-flight on its own chocolate band, and leaves before the landing.
- The landing: as the flight nears the exit, the first shelf ("Fresh out of the oven") rises over the stage on a rounded Meringue counter and comes to rest where the stage lets go. No empty band between the tunnel and the shelf. The intro and search follow the shelf.
- Takes at most 250svh of scroll; a "Skip to the shelf" pill is always visible until the shelf arrives.
- Capable phones run the full scene with fewer shader octaves and a lower pixel ratio. `prefers-reduced-motion`, data saving, no WebGL, or a genuinely weak device (fewer than 4 cores, under 4 GB) gets a single still render of the open oven with the shelf directly below.
- The first-screen still is the LCP image: AVIF and WebP at 720–2160px, preloaded at high priority; the 3D scene loads after the page has settled.

### 404
- In the site's voice: a cold, closed oven, the h1 "Nothing's baking here" / "לא נאפה כאן כלום", and a link back to the shelf. HTTP 404.

### Share images
- Built with next/og: the site image is the open-oven poster beside the name and tagline; each app's image is its icon, name and tagline. Hebrew is set in Rubik, right to left (word runs reversed into visual order, since satori has no bidi).

## Do's and Don'ts

### Do:
- **Do** keep Meringue as the ground and let apps' own colors pop on Sugar cards.
- **Do** theme browser surfaces: text selection in Plum Tint with chocolate text, caret in Plum, focus rings in Plum.
- **Do** test every screen in both English and Hebrew, at 390px and 1440px.
- **Do** use the bakery voice sparingly: section titles and badges, not every label.

### Don't:
- **Don't** use green anywhere (Karin's call).
- **Don't** use gray, gradient text, glass blur, or one-sided accent borders.
- **Don't** put a kicker or section number above headings.
- **Don't** animate anything other than the oven hero unless it answers a user action (hovers, the page transition after a click).
- **Don't** use emoji as icons; use one drawn stroke icon set (Lucide, 1.75px stroke).
- **Don't** let the pink become cute-only: chocolate text, real content and straight copy keep it a serious store.
