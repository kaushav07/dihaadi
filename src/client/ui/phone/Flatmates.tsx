import type { Bridge } from "../../bridge";
import { act, errorText, type useEconomy } from "../../economy-state";
import { toast } from "../../toasts";

type View = NonNullable<ReturnType<typeof useEconomy>>;

/**
 * The flatmates in a shared flat: who they are and how it is between you, this week's rota
 * (do your chore here), and the day's moment in the flat with its choices.
 */
export function Flatmates({ bridge, flat }: { bridge: Bridge; flat: NonNullable<View["flat"]> }) {
  async function run(path: string, body: unknown, ok: (view: Record<string, unknown>) => string) {
    const r = await act(path, body);
    if (!r.ok) {
      toast(errorText(r.error), "pink", "⚠️");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(ok(r.view), "green", "🏠");
  }

  return (
    <section class="ec-card">
      <h3>Flatmates</h3>
      <ul class="ec-list">
        {flat.mates.map((m) => (
          <li key={m.id} class="ec-row">
            <span class="ec-grow">
              {m.name}
              <small>{m.traitLabel}</small>
            </span>
            <span class="ec-tag">{m.bondLabel}</span>
          </li>
        ))}
      </ul>

      <h3>Is hafte ka rota</h3>
      <ul class="ec-list">
        {flat.rota.map((r) => (
          <li key={r.chore} class="ec-row">
            <span class="ec-grow">
              {r.label}
              <small>{r.who}</small>
            </span>
            {r.mine &&
              (r.done ? (
                <span class="ec-muted">Done ✓</span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void run("/flat/chore", { chore: r.chore }, () =>
                      r.chore === "water" ? "Do can upar le aaye. Baaki ne UPI kar diya." : "Ho gaya. Flat khush.",
                    )
                  }
                >
                  Karo
                </button>
              ))}
          </li>
        ))}
      </ul>

      {flat.today && (
        <div class="ec-option ec-choices">
          <p>{flat.today.text}</p>
          {flat.today.choices.map((c) => (
            <button
              type="button"
              key={c.id}
              onClick={() =>
                void run("/flat/answer", { choice: c.id }, (view) => (view.answered as { reply: string }).reply)
              }
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
