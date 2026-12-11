import { LitElement, css, html } from 'lit';
import { store, StoreController } from '../store';
import { shared } from '../styles';
import { routeTo } from '../router';

/** "Who's singing?" Netflix-style profile tiles. */
export class KidPicker extends LitElement {
  static styles = [shared, css`
    :host { flex: 1; display: flex; flex-direction: column; }
    main { flex: 1; display: grid; place-content: center; gap: 32px; padding: 24px; text-align: center; }
    h1 { font-size: clamp(2rem, 5vw, 3.2rem); }
    .kids { display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(16px, 3vw, 36px); }
    a.kid {
      display: grid; justify-items: center; gap: 10px; text-decoration: none; color: inherit;
      border-radius: 28px; padding: 8px; outline: none;
    }
    .face {
      width: clamp(110px, 18vw, 180px); aspect-ratio: 1; border-radius: 32px;
      display: grid; place-items: center; font-size: clamp(3.5rem, 9vw, 6rem);
      box-shadow: var(--shadow); border: 5px solid transparent;
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    a.kid:hover .face, a.kid:focus-visible .face { transform: scale(1.06); border-color: #fff; }
    a.kid:active .face { transform: scale(0.97); }
    .name { font-weight: 800; font-size: clamp(1.2rem, 2.5vw, 1.6rem); }
    .empty { max-width: 420px; padding: 32px; display: grid; gap: 16px; justify-items: center; }
    footer { display: flex; justify-content: flex-end; padding: 12px 16px; }
  `];

  sc = new StoreController(this);

  render() {
    const kids = store.kids;
    return html`
      <main>
        ${kids.length ? html`
          <h1>${kids.some((k) => k.instruments?.some((i) => i !== 'voice')) ? "Who's playing?" : "Who's singing?"}</h1>
          <div class="kids">
            ${kids.map((k) => html`
              <a class="kid" href=${routeTo('kid', k.id)}>
                <div class="face" style="background:${k.color}">${k.avatar}</div>
                <div class="name">${k.name}</div>
              </a>`)}
          </div>` : html`
          <div class="card empty">
            <div style="font-size:3rem">👋</div>
            <h2>Welcome!</h2>
            <p class="muted">Add a profile for each child, then pick which songs they can sing.</p>
            <a href="#/parent/kids"><button class="primary big">Set up profiles</button></a>
          </div>`}
      </main>
      <footer><a href="#/parent"><button class="bare">🔒 Grown-ups</button></a></footer>`;
  }
}
customElements.define('kid-picker', KidPicker);
