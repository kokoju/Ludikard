---
name: Ludikard Board Game Commerce
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#464555'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#777587'
  outline-variant: '#c7c4d8'
  surface-tint: '#4d44e3'
  primary: '#3525cd'
  on-primary: '#ffffff'
  primary-container: '#4f46e5'
  on-primary-container: '#dad7ff'
  inverse-primary: '#c3c0ff'
  secondary: '#855300'
  on-secondary: '#ffffff'
  secondary-container: '#fea619'
  on-secondary-container: '#684000'
  tertiary: '#005338'
  on-tertiary: '#ffffff'
  tertiary-container: '#006e4c'
  on-tertiary-container: '#7df1bd'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e2dfff'
  primary-fixed-dim: '#c3c0ff'
  on-primary-fixed: '#0f0069'
  on-primary-fixed-variant: '#3323cc'
  secondary-fixed: '#ffddb8'
  secondary-fixed-dim: '#ffb95f'
  on-secondary-fixed: '#2a1700'
  on-secondary-fixed-variant: '#653e00'
  tertiary-fixed: '#85f8c4'
  tertiary-fixed-dim: '#68dba9'
  on-tertiary-fixed: '#002114'
  on-tertiary-fixed-variant: '#005137'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  display-hero:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: '800'
    lineHeight: 56px
    letterSpacing: -0.03em
  display-hero-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '800'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  title-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
  title-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  price-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '800'
    lineHeight: 28px
    letterSpacing: -0.02em
  price-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '700'
    lineHeight: 20px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.04em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.02em
  code-sql:
    fontFamily: Space Mono
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-2xs: 0.25rem
  space-xs: 0.5rem
  space-sm: 0.75rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
  space-2xl: 3rem
---

## Brand & Style
The design system balances the playful, tactile excitement of modern hobby board gaming with the rigorous clarity required of an academic SQL Server database demonstration. Targeted at tabletop enthusiasts, collectors, and casual players across Costa Rica, the interface projects reliability, community warmth, and structured transparency.

The aesthetic blends **Modern Tactile UI** with **Systematic Precision**:
- **Tactile Softness:** Generous radii, pill badges, and layered elevation evoke the physical touchpoints of premium game components, cards, chits, and acrylic tokens.
- **Relational Integrity:** Explicit transaction states, audit status indicators, and unambiguous data views anchor the UI in database predictability, making relational queries (inventory pools, preorder reservations, order state transitions) immediately legible to users and academic evaluators.
- **Emotional Resonance:** High-energy contrast points against neutral card stocks spark exploration without chaotic noise.

## Colors
The system operates natively in a clean, high-clarity light mode to present complex catalog relational trees (base games, nested expansions, SKU configurations) with maximum readability.

### Core Swatches
- **Primary Indigo (`#4F46E5` / Hover `#4338CA`):** Anchors core actions, global navigation, active filters, and primary system identity.
- **Accent Amber (`#F59E0B` / Active `#D97706`):** Drives urgency, highlight deals, pre-order triggers, and primary commercial calls-to-action.
- **Canvas Base (`#F8FAFC`):** Soft, blue-gray neutral providing contrast for pure white card tiles.
- **Surface Elevation (`#FFFFFF`):** High-clarity component containers.
- **Divider & Border Neutral (`#E2E8F0`):** Subtle structural boundaries between data rows and card slots.

### Semantic Transaction & Order Workflow
Explicit mapped state colors ensure relational database records translate intuitively:
- **Pendiente (Draft / Unpaid):** Neutral Slate (`#64748B`, light bg `#F1F5F9`)
- **Confirmado (Committed Transaction):** Trust Blue (`#2563EB`, light bg `#EFF6FF`)
- **En preparación (Fulfillment Processing):** Amber (`#D97706`, light bg `#FEF3C7`)
- **Enviado (In Transit):** Deep Orchid/Purple (`#7C3AED`, light bg `#F5F3FF`)
- **Entregado (Closed / Success):** Emerald Green (`#059669`, light bg `#ECFDF5`)
- **Cancelado / Revertido (Rollback / Void):** Ruby Red (`#DC2626`, light bg `#FEF2F2`)

### Stock & Inventory Badges
- **Disponible:** Forest Green (`#059669`) badge with filled dot indicator.
- **Últimas unidades:** Warm Amber (`#D97706`) with flashing pulse container.
- **Agotado:** Muted Gray (`#94A3B8`) on faded border (`#CBD5E1`).

## Typography
Plus Jakarta Sans was chosen for its approachable geometry, distinct letterforms, and structural weight distribution. It delivers high personality in title scales and remains functional when parsing high-density inventory cards, order breakdown tables, and SQL parameter labels.

### Currency Formatting Rules
- All prices must display the Costa Rican Colón (`₡`) currency sign followed immediately by digit values formatted with thousands separators: `₡32,500`.
- Standard price displays utilize `price-lg` or `price-sm` with a weight of 700 or 800 to ensure instantaneous scanability in multi-card grids.
- Original list prices on discounted items utilize `body-md` in `#94A3B8` with an active strikethrough.

## Layout & Spacing
The layout follows a responsive 12-column fluid grid system pinned to a maximum container width of `1280px` to maintain optimal line-length and product card proportions.

### Grid Breakpoints
- **Desktop (≥1024px):** 12 columns, `1.5rem` (24px) gutters, `2rem` (32px) margins. Product grids default to 4 columns.
- **Tablet (768px – 1023px):** 8 columns, `1.25rem` (20px) gutters, `1.5rem` (24px) margins. Product grids adapt to 3 columns.
- **Mobile (<768px):** 4 columns, `1rem` (16px) gutters, `1rem` (16px) margins. Product grids render in 2 columns with condensed metadata chips.

### Spacing Model
Vertical stacking leverages strict token steps:
- `space-xs` (8px) separates badge tags from title headings.
- `space-sm` (12px) partitions form inputs from helper validation messages.
- `space-md` (16px) defines standard card inner padding and list row heights.
- `space-lg` (24px) defines modal container padding and card grid vertical row gaps.
- `space-2xl` (48px) anchors top-level catalog section dividers.

## Elevation & Depth
Depth is communicated through warm-tinted ambient drop shadows combined with explicit 1px surface borders (`#E2E8F0`). This hybrid prevents flat ambiguity while eliminating heavy drop shadow clutter.

### Elevation Hierarchy
- **Level 0 (Flat Ground):** Canvas background (`#F8FAFC`). No shadow.
- **Level 1 (Card / Resting Surface):** `box-shadow: 0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.05); border: 1px solid #E2E8F0;`
- **Level 2 (Hover State / Popovers):** Used when hovering game cards or expanding SKU lists. `box-shadow: 0 10px 15px -3px rgba(79, 70, 229, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.04); transform: translateY(-2px);`
- **Level 3 (Sticky Nav / Drawers):** `box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04);`
- **Level 4 (Transaction Dialogs / Modal Overlays):** Overlay backdrop utilizes `rgba(15, 23, 42, 0.4)` with a `4px` blur filter. Modals feature `box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.25);`

## Shapes
The shape philosophy favors organic, welcoming curves that reflect game tokens, cards, and box sleeves:
- **Default Elements (`rounded-md`):** Checkboxes, form fields, and table action buttons use `0.5rem` (8px).
- **Cards & Containers (`rounded-xl` / `rounded-2xl`):** Game catalog cards, summary panels, and purchase checkout boxes utilize `1rem` (16px) or `1.5rem` (24px).
- **Status Pills & Chips (`rounded-full`):** All tags denoting expansions, inventory state, preorder status, and order tracking employ complete pill caps (`9999px`).
- **Product Image Frames:** All box artwork is framed inside `rounded-xl` masks with an inner inset border (`inset 0 0 0 1px rgba(0, 0, 0, 0.05)`) to preserve clean box edges on pure white images.

## Components

### Buttons
- **Primary Action (Add to Cart / Place Order):** Solid Indigo (`#4F46E5`), text white, `rounded-xl`, height 44px (`space-md` horizontal pad). Hover transitions to `#4338CA`.
- **Pre-Order CTA (Special Deal / Reserve):** Solid Amber (`#F59E0B`), text `#78350F` (high contrast amber-black), `rounded-xl`, height 44px. Hover transitions to `#D97706` with white text.
- **Secondary / Ghost:** Transparent background, `1px solid #E2E8F0`, text `#1E293B`. Hover shifts to `#F1F5F9`.

### Chips & Metadata Badges
- **Expansion Identifier:** Indigo tint container (`#EEF2FF`), text `#4338CA`, border `1px solid #C7D2FE`, uppercase `label-md`. Prefixed with an icon or "EXPANSIÓN".
- **Pre-Order Badge:** Flame Amber container (`#FEF3C7`), text `#92400E`, border `1px solid #FDE68A`.
- **Stock Indicators:**
  - *Disponible:* Green badge (`#ECFDF5`), `#065F46` label.
  - *Últimas Unidades:* Amber badge (`#FFFBEB`), `#92400E` label, contains current quantity variable (`"¡Solo 2 disponibles!"`).
  - *Agotado:* Neutral gray (`#F1F5F9`), text `#64748B`. Disables the purchase button.

### Game Catalog Cards
- Composed of:
  1. Image Container (with top-left status pill stack: "Expansión", "Preventa").
  2. Game Meta: Player count (`2-4 Jugadores`), Play time (`45-60 min`), Recommended Age (`14+`).
  3. Title (`title-sm` or `title-md`).
  4. Parent Game Anchor (for expansions: "Requiere juego base [Nombre]").
  5. Price block displaying Colón value (`price-lg`) alongside current stock indicator.
  6. Action button row.

### Database Feedback Banners (SQL Server Demonstrations)
Academic transaction feedback banners render inline or via fixed toast prompts:
- **Transaction Committed (`COMMIT TRAN`):** Green border `#10B981`, surface `#ECFDF5`, check icon. Displays: "Transacción exitosa: Pedido #LDK-8921 registrado correctamente."
- **Concurrency / Validation Error:** Red border `#EF4444`, surface `#FEF2F2`. Displays: "Conflicto de concurrencia: Stock insuficiente durante la reserva (ROLLBACK ejecutado)." Includes technical subtext formatted with `code-sql`.
- **Stored Procedure Feedback:** Deep Indigo border `#6366F1`, surface `#EEF2FF`, terminal icon showing return parameters (e.g., `sp_CalcularImpuestosCR @Subtotal, @IVA = 13%`).

### Form Inputs & Selects
- Height 42px, radius `rounded-lg`, border `1px solid #CBD5E1`, background `#FFFFFF`.
- Focus state: `border-color: #4F46E5`, `box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.15)`.
- Input validation labels use `body-sm` in `#DC2626` when constraint validation triggers.