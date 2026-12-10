import { css } from 'lit';

/** Shared control styles for every component's shadow root. */
export const shared = css`
  :host { display: block; }
  button {
    font: inherit;
    font-weight: 700;
    border-radius: var(--radius);
    border: 2px solid var(--card-border);
    background: var(--card);
    color: var(--text);
    padding: 10px 18px;
    cursor: pointer;
    min-height: 44px;
    transition: transform 0.08s ease, background 0.15s ease;
    touch-action: manipulation;
  }
  button:hover { background: var(--primary-soft); }
  button:active { transform: scale(0.97); }
  button:disabled { opacity: 0.5; cursor: default; transform: none; }
  button.primary { background: var(--primary); border-color: var(--primary-dark); color: #fff; }
  button.primary:hover { background: var(--primary-dark); }
  button.big { font-size: 1.3rem; padding: 14px 28px; border-radius: 20px; }
  button.bare { background: transparent; border-color: transparent; }
  button.bare:hover { background: var(--primary-soft); }
  button.danger { color: var(--danger); }
  button.danger:hover { background: #FDECEC; border-color: var(--danger); }
  button:focus-visible, input:focus-visible, select:focus-visible {
    outline: none; box-shadow: 0 0 0 3px var(--ring);
  }
  input, select {
    font: inherit;
    color: var(--text);
    background: var(--card);
    border: 2px solid var(--card-border);
    border-radius: 10px;
    padding: 8px 12px;
    min-height: 44px;
  }
  input[type="checkbox"], input[type="radio"] { min-height: 0; width: 22px; height: 22px; accent-color: var(--primary); }
  input[type="range"] { accent-color: var(--primary); padding: 0; border: none; }
  label { font-weight: 600; }
  .card {
    background: var(--card);
    border: 2px solid var(--card-border);
    border-radius: 20px;
    box-shadow: var(--shadow);
  }
  .muted { color: var(--text-light); }
  .row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .grow { flex: 1; }
  .error { color: var(--danger); font-weight: 600; }
  h1, h2, h3 { margin: 0; line-height: 1.2; }
  .topbar {
    display: flex; align-items: center; gap: 12px;
    padding: 12px max(16px, env(safe-area-inset-left)) 12px max(16px, env(safe-area-inset-right));
  }
`;

/** Colors offered for kid profiles. */
export const KID_COLORS = ['#6C4BE0', '#E5484D', '#F59E0B', '#22C55E', '#0EA5E9', '#EC4899', '#14B8A6', '#8B5CF6'];
/** Avatars offered for kid profiles. */
export const KID_AVATARS = ['🦊', '🐼', '🦄', '🐸', '🐯', '🐙', '🦁', '🐰', '🐨', '🐵', '🐧', '🦖', '🐱', '🐶', '🦋', '🐢'];
