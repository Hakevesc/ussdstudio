/**
 * components/SettingsPanel.tsx
 * Per-project settings: start numbering, rows per slide, slide ratio,
 * USSD access code and the screen character limit.
 */
import type { Ratio, USSDEncoding } from "../models/types";
import { DEFAULT_MAX_CHOICE_LENGTH, ROW_OPTIONS } from "../models/types";
import { selectCurrentScreen, useProjectStore } from "../store/useProjectStore";

export function SettingsPanel() {
  const settings = useProjectStore((s) => s.project.settings);
  const current = useProjectStore(selectCurrentScreen);
  const setStart = useProjectStore((s) => s.setStart);
  const setRowsPerSlide = useProjectStore((s) => s.setRowsPerSlide);
  const setRatio = useProjectStore((s) => s.setRatio);
  const setUssdCode = useProjectStore((s) => s.setUssdCode);
  const setSpecVersion = useProjectStore((s) => s.setSpecVersion);
  const setMaxMenuItems = useProjectStore((s) => s.setMaxMenuItems);
  const setMaxChoiceLength = useProjectStore((s) => s.setMaxChoiceLength);
  const setActiveLanguage = useProjectStore((s) => s.setActiveLanguage);
  const setLanguageConfig = useProjectStore((s) => s.setLanguageConfig);
  const setPaginationOption = useProjectStore((s) => s.setPaginationOption);
  const advanced = useProjectStore((s) => s.uiMode === "advanced");
  const setShowAnswers = useProjectStore((s) => s.setShowAnswers);
  const setNavCode = useProjectStore((s) => s.setNavCode);
  const nav = settings.nav;

  const start = current?.start ?? 0;

  return (
    <div className="settings">
      <span className="setTitle">Settings</span>

      <div className="optRow">
        <span className="optLbl">Start numbering at</span>
        <div className="optSeg">
          {[0, 1].map((v) => (
            <label key={v} className="optBtn">
              <input
                type="radio"
                name="startNum"
                value={v}
                checked={start === v}
                onChange={() => setStart(v)}
              />
              <span>{v}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="optRow">
        <span className="optLbl">Rows per slide</span>
        <div className="optSeg">
          {ROW_OPTIONS[settings.ratio].map((v) => (
            <button
              key={v}
              className={settings.rowsPerSlide === v ? "act" : ""}
              onClick={() => setRowsPerSlide(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="optRow">
        <span className="optLbl">Slide ratio</span>
        <div className="optSeg">
          {(["16:9", "4:3"] as Ratio[]).map((r) => (
            <label key={r} className="optBtn">
              <input
                type="radio"
                name="ratio"
                value={r}
                checked={settings.ratio === r}
                onChange={() => setRatio(r)}
              />
              <span>{r}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="optRow">
        <span className="optLbl">USSD code</span>
        <input
          className="opt-input"
          value={!settings.ussdCode || settings.ussdCode === "*805#" ? "*777#" : settings.ussdCode}
          onChange={(e) => setUssdCode(e.target.value)}
        />
      </div>

      <div className="navcodes" title="What the caller types for each footer row, and the name shown after it">
        <span className="optLbl">Navigation codes</span>
        <div className="navcodes-head">
          <span />
          <span>Code</span>
          <span>Name</span>
        </div>
        {(
          [
            ["back", "Back"],
            ["home", "Home"],
            ["next", "Next page"],
          ] as const
        ).map(([key, what]) => (
          <div key={key} className="navcodes-row">
            <span>{what}</span>
            {/* Uncontrolled and committed on blur: the store rewrites rows on
                screens to match, so it should not run on every keystroke. */}
            <input
              key={key + "c" + nav[key].code}
              className="opt-input"
              defaultValue={nav[key].code}
              aria-label={what + " code"}
              onBlur={(e) => setNavCode(key, { code: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            <input
              key={key + "l" + nav[key].label}
              className="opt-input"
              defaultValue={nav[key].label}
              aria-label={what + " name"}
              onBlur={(e) => setNavCode(key, { label: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
          </div>
        ))}
      </div>

      <div className="optRow" title="Highlight the chosen option and fill the reply box on every slide, so a download reads as a walk-through">
        <span className="optLbl">Show answers</span>
        <div className="optSeg">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              className={settings.showAnswers === v ? "act" : ""}
              onClick={() => setShowAnswers(v)}
            >
              {v ? "On" : "Off"}
            </button>
          ))}
        </div>
      </div>

      <div className="optRow">
        <span className="optLbl">Choice length</span>
        <input
          className="opt-input"
          type="number"
          min={1}
          title="Most characters allowed in one pasted list choice"
          value={settings.maxChoiceLength}
          onChange={(e) => setMaxChoiceLength(Number(e.target.value) || DEFAULT_MAX_CHOICE_LENGTH)}
        />
      </div>

      {advanced && (
        <>
          <div className="optRow">
            <span className="optLbl">Menu capacity</span>
            <input
              className="opt-input"
              type="number"
              min={1}
              title="Content items allowed on one page, before navigation rows"
              value={settings.maxMenuItems}
              onChange={(e) => setMaxMenuItems(Number(e.target.value) || 8)}
            />
          </div>

          <div className="optRow">
            <span className="optLbl">Editing in</span>
            <div className="optSeg">
              {settings.languages.map((l) => (
                <button
                  key={l.code}
                  className={settings.activeLanguage === l.code ? "act" : ""}
                  title={"Render the flow in " + l.label}
                  onClick={() => setActiveLanguage(l.code)}
                >
                  {l.code.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Limits are per language: the same flow paginates differently under
              GSM-7 and UCS-2, so each one carries its own ceiling (§4). */}
          {settings.languages.map((l) => (
            <div key={l.code} className="lang-block">
              <span className="lang-name">{l.label}</span>
              <div className="optRow">
                <span className="optLbl">Encoding</span>
                <div className="optSeg">
                  {(["GSM-7", "UCS-2"] as USSDEncoding[]).map((enc) => (
                    <button
                      key={enc}
                      className={l.encoding === enc ? "act" : ""}
                      onClick={() => setLanguageConfig(l.code, { encoding: enc })}
                    >
                      {enc}
                    </button>
                  ))}
                </div>
              </div>
              <div className="optRow">
                <span className="optLbl">Char limit</span>
                <input
                  className="opt-input"
                  type="number"
                  min={1}
                  value={l.maxCharacters}
                  onChange={(e) =>
                    setLanguageConfig(l.code, { maxCharacters: Number(e.target.value) || 1 })
                  }
                />
              </div>
            </div>
          ))}

          <div className="optRow">
            <span className="optLbl">Auto pagination</span>
            <div className="optSeg">
              <button
                className={settings.pagination.auto ? "act" : ""}
                onClick={() => setPaginationOption({ auto: true })}
              >
                On
              </button>
              <button
                className={!settings.pagination.auto ? "act" : ""}
                title="Long screens are reported but never split"
                onClick={() => setPaginationOption({ auto: false })}
              >
                Off
              </button>
            </div>
          </div>

          <div className="optRow">
            <span className="optLbl">Add automatically</span>
            <div className="optSeg">
              {(
                [
                  ["autoNext", "Next"],
                  ["autoBack", "Back"],
                  ["autoHome", "Home"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={settings.pagination[key] ? "act" : ""}
                  title={"Toggle the generated " + label + " row"}
                  onClick={() => setPaginationOption({ [key]: !settings.pagination[key] })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="optRow">
            <span className="optLbl">Numbering</span>
            <div className="optSeg">
              <button
                className={settings.pagination.numbering === "continue" ? "act" : ""}
                title="Page 2 keeps counting: 9, 10, 11"
                onClick={() => setPaginationOption({ numbering: "continue" })}
              >
                Continue
              </button>
              <button
                className={settings.pagination.numbering === "restart" ? "act" : ""}
                title="Page 2 starts from the first number again"
                onClick={() => setPaginationOption({ numbering: "restart" })}
              >
                Restart
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}