## Design System: Cafe ERP

### Design Dials
- **Motion:** 1/10 — Subtle
- **Density:** 6/10 — Standard

### Pattern
- **Name:** App Shell (Sidebar + Filterable Data Table + Detail Panel)
- **Conversion Focus:** Internal application workflow — optimize for scan speed, keyboard navigation, and data density rather than marketing conversion.
- **CTA Placement:** Toolbar action buttons (no marketing hero or trial CTA)
- **Color Strategy:** High-contrast neutral surfaces, crisp 1px borders, semantic status badges
- **Sections:** Sidebar / Top Navigation > Filter & Search Bar > KPI / Status Strip > Primary Data Table > Detail Panel

### Style
- **Name:** Data-Dense Dashboard
- **Mode Support:** Light supported | Dark supported
- **Keywords:** Multiple charts/widgets, data tables, KPI cards, minimal padding, grid layout, space-efficient, maximum data visibility
- **Best For:** Business intelligence dashboards, financial analytics, enterprise reporting, operational dashboards, data warehousing
- **Performance:** cost:low|drivers:none | **Accessibility:** risk:low|requires:contrast-text-4.5,keyboard,visible-focus,reduced-motion

### Colors
| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#1C1917` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#44403C` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#A16207` | `--color-accent` |
| On Accent/CTA | `#FFFFFF` | `--color-on-accent` |
| Background | `#FAFAF9` | `--color-background` |
| Foreground | `#0C0A09` | `--color-foreground` |
| Card | `#FFFFFF` | `--color-card` |
| Card Foreground | `#0C0A09` | `--color-card-foreground` |
| Muted | `#E8ECF0` | `--color-muted` |
| Muted Foreground | `#475569` | `--color-muted-foreground` |
| Border | `#D6D3D1` | `--color-border` |
| Destructive | `#DC2626` | `--color-destructive` |
| On Destructive | `#FFFFFF` | `--color-on-destructive` |
| Ring | `#1C1917` | `--color-ring` |

*Notes: Premium dark + gold accent [Accent adjusted from #CA8A04]*

### Typography
- **Heading:** Cormorant
- **Body:** Montserrat
- **Mood:** luxury, high-end, fashion, elegant, refined, premium
- **Best For:** Fashion brands, luxury e-commerce, jewelry, high-end services
- **Google Fonts:** https://fonts.googleapis.com/css2?family=Cormorant:wght@400;500;600;700&family=Montserrat:wght@300;400;500;600;700&display=swap
- **CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Cormorant:wght@400;500;600;700&family=Montserrat:wght@300;400;500;600;700&display=swap');
```

### Key Effects
Hover tooltips, chart zoom on click, row highlighting on hover, smooth filter animations, data loading spinners

### Motion
**Scroll Reveal** (Subtle) — Trigger: scroll (viewport enter) | Duration: 300-400ms | Easing: `power1.out`
```js
gsap.from(el, { opacity: 0, y: 12, duration: 0.35, ease: 'power1.out', scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none reverse' } });
```
*Framework notes: Requires the ScrollTrigger plugin registered once via gsap.registerPlugin(ScrollTrigger); Use matchMedia('(prefers-reduced-motion: reduce)') to skip non-essential motion and render the final state immediately*
- ✅ Keep the y offset small (8-16px) so it reads as a fade, not a slide
- ❌ Don't reveal below-the-fold content needed for SEO/crawlers as invisible-by-default without a no-JS fallback

### Avoid (Anti-patterns)
- Vibrant & Block-based
- Playful colors

### Pre-Delivery Checklist
- [ ] No emojis as icons (use SVG: Heroicons/Lucide)
- [ ] cursor-pointer on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard nav
- [ ] prefers-reduced-motion respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px

### Cafe ERP Overrides (Mobile-First, Ánh Sáng Quán, Máy Yếu, CSP)
- **Typography (CSP & LCP):** Dùng font hệ thống hỗ trợ đầy đủ dấu tiếng Việt (`system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif`); không tải Google Fonts ngoài để giữ CSP `font-src 'self'` và LCP < 2,5 s trên máy yếu.
- **Motion (Máy yếu):** Không cài GSAP hay blur/shadow nặng; chỉ dùng CSS transition ≤ 150ms và vô hiệu hóa khi `prefers-reduced-motion: reduce`.
- **Thao tác một tay (Mobile-first):** Mọi nút/tab/ô nhập đạt tối thiểu `44x44px` (`min-h-11 min-w-11`); vùng hành động chính ở nửa dưới màn hình.
- **Điều hướng theo vai trò:**
  - `staff`: Thanh tab dưới (`Order`, `Ca của tôi`, `Chấm công`, `Phiếu lương`) + thanh đỉnh gọn (tên chi nhánh/vai trò, tài khoản).
  - `manager` / `admin`: Desktop sidebar trái + Mobile thanh tab dưới + menu quản lý (`Tổng quan`, `Lịch & Ca`, `Kho`, `Báo cáo`; riêng `admin` thêm `Nhân sự & Lương`).
- **Tương phản ánh sáng quán:** Nền `#FAFAF9` + thẻ `#FFFFFF` + viền `1px #D6D3D1` + chữ `#0C0A09` và accent `#A16207` đạt tối thiểu WCAG AA (≥ 4.5:1).


