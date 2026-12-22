import type { CodeRule, RuleEdit } from "@repo/element-index";
import { Plus } from "lucide-react";
import { type KeyboardEvent, useCallback, useId, useMemo, useRef, useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import { ExpressionField } from "#src/components/organigram/expression-field";
import { SettingField, useCommit, writeFailed } from "#src/components/organigram/part-settings";
import { Button } from "#src/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { bodyOfCheck, checkOfBody, completeValue } from "#src/components/value-completion";
import { WritersOnly } from "#src/components/writers-only";
import { cn } from "#src/lib/utils";

// The rules in code of a field or of a schema (G3, « Contraintes en code »). A rule that only
// checks (`.refine`, `.superRefine`) shows its check as code, in the colours of the editor, and a
// `.refine` its message: each is written in its place when its field is left or on Entrée, as the
// settings of a drawer are, and « Retirer » takes the rule off. A check is shown as its body, a
// code block over `value` that completes it (R24): `(value) =>` is written around it. A rule that changes the value
// (`.trim()`, `.transform`) shows its code: it changes in the Code view. The button after them
// adds a `.refine`: a block with its check and its message, written once its check is. element-index's writer writes each (edit-rules.ts).

/** Writes an edit of a rule in code: why it could not, or nothing. */
export type EditRule = (edit: RuleEdit) => Promise<string | undefined>;

/** Adds a rule with that check and that message: why it could not, or nothing. */
export type AddRule = (check: string, message: string) => Promise<string | undefined>;

/** What zod says when a `.refine` gives no message. */
const ZOD_MESSAGE = "Invalid input";

/** A `.superRefine` says its messages in its check: it has no message of its own. */
const saysItsMessages = (rule: CodeRule) => /^\.\s*superRefine\b/.test(rule.code);

/**
 * The keys of a check: Entrée writes it (Maj Entrée starts a line, which the field makes), Échap
 * puts it back, or `onEscape` when there is nothing to put back.
 */
function checkKeys(
  event: KeyboardEvent<HTMLTextAreaElement>,
  write: () => void,
  escape: (() => void) | undefined,
) {
  if (event.key === "Enter") {
    event.preventDefault();
    write();
  } else if (event.key === "Escape" && escape) {
    // The first Échap puts the check back; the next closes the popover.
    event.preventDefault();
    event.stopPropagation();
    escape();
  }
}

/** The check of a rule, written in its place when it changes. */
function CheckField({
  check,
  members,
  disabled,
  onCommit,
}: {
  /** The check as the code has it, a function. */
  check: string;
  members: readonly string[];
  disabled: boolean;
  onCommit: (check: string) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  // A function of `value` shows its body, and is written back around it; any other shape (another
  // parameter name, a function of its own) is shown, and written, as it is.
  const body = bodyOfCheck(check);
  const current = body ?? check;
  const [draft, setDraft] = useState(current);
  const { error, setError, commit, putBack, fieldProps } = useCommit<string>({
    current,
    disabled,
    onCommit: (next) => onCommit(body === undefined ? next : checkOfBody(next)),
    onSync: (reading, typedSince) =>
      setDraft((now) => (reading && typedSince(now.trim()) ? now : current)),
  });
  const field = fieldProps(id, false);
  // The key of a write is the check itself, as `current` is.
  const write = () => commit(draft.trim(), draft.trim());
  const complete = useMemo(() => completeValue(members), [members]);
  return (
    <Field data-invalid={error ? true : undefined} className="gap-1">
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">
        {t("rules.check")}
      </FieldLabel>
      <ExpressionField
        {...field}
        id={id}
        label={t("rules.check")}
        value={draft}
        complete={body === undefined ? undefined : complete}
        readOnly={disabled || field.readOnly}
        onValue={(next) => {
          setDraft(next);
          setError(undefined);
        }}
        onBlur={write}
        onKeyDown={(event) =>
          checkKeys(event, write, draft !== current || error ? putBack : undefined)
        }
      />
      <FieldError id={`${id}-error`} className="text-xs">
        {error}
      </FieldError>
    </Field>
  );
}

/** A rule in code: its check and its message when it only checks, else its code, read only. */
function Rule({
  rule,
  number,
  members,
  disabled,
  onRule,
}: {
  rule: CodeRule;
  /** Its place among the rules, from 1: what names it. */
  number: number;
  members: readonly string[];
  disabled: boolean;
  onRule: EditRule | undefined;
}) {
  const { t } = useTranslation("fields");
  const where = { at: rule.at.from, code: rule.code };
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string>();
  const remove = async () => {
    if (!onRule) return;
    setRemoving(true);
    setRemoveError(undefined);
    try {
      setRemoveError(await onRule({ kind: "rule-remove", ...where }));
    } catch (failure) {
      console.error(failure);
      setRemoveError(writeFailed());
    } finally {
      setRemoving(false);
    }
  };
  // Only a rule that checks changes here: the others change the value.
  const checking = onRule && rule.check !== undefined ? { onRule, check: rule.check } : undefined;
  return (
    <li
      role="group"
      aria-label={t("rules.rule", { number, name: rule.name })}
      className="flex flex-col gap-1.5 rounded-md border bg-muted/30 p-2"
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="truncate font-mono text-xs">{rule.name}</span>
        {checking && (
          <RemoveButton
            label={t("rules.remove", { number })}
            className="size-6 shrink-0 [&_svg]:size-3.5"
            disabled={disabled || removing}
            onClick={() => void remove()}
          />
        )}
      </div>
      {checking === undefined ? (
        <>
          <code className="font-mono text-xs break-all text-muted-foreground">{rule.code}</code>
          {onRule && (
            <span className="text-xs text-muted-foreground">{t("rules.changeInCode")}</span>
          )}
        </>
      ) : (
        <>
          <CheckField
            check={checking.check}
            members={members}
            disabled={disabled}
            onCommit={(next) => checking.onRule({ kind: "rule-check", ...where, check: next })}
          />
          {saysItsMessages(rule) ? (
            <span className="text-xs text-muted-foreground">{t("rules.superRefine")}</span>
          ) : rule.messageCode === undefined ? (
            <SettingField
              label={t("rules.message")}
              value={rule.message}
              placeholder={ZOD_MESSAGE}
              disabled={disabled}
              onCommit={(message) => checking.onRule({ kind: "rule-message", ...where, message })}
            />
          ) : (
            <p className="text-xs break-all text-muted-foreground">
              <Trans
                t={t}
                i18nKey="rules.messageInCode"
                values={{ code: rule.messageCode }}
                components={{ code: <code className="font-mono" /> }}
              />
            </p>
          )}
        </>
      )}
      <FieldError className="text-xs">{removeError}</FieldError>
    </li>
  );
}

/**
 * A new rule, at once a block as the others, with its two fields (R25): its check and its message.
 * Nothing is written while the check is empty, so an empty block leaves the code as it is; with a
 * check, Entrée in either field, or leaving the block, writes the rule (with its message), which
 * then shows with the others. The trash gives it up, Échap too.
 */
function NewRule({
  label,
  members,
  placeholder,
  disabled,
  onAdd,
  onDone,
}: {
  label: string;
  members: readonly string[];
  placeholder: string;
  disabled: boolean;
  onAdd: AddRule;
  /** The rule is written, or given up: whether the focus goes back to the button. */
  onDone: (refocus: boolean) => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const [check, setCheck] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const complete = useMemo(() => completeValue(members), [members]);
  // The rule on its way, and the last one refused: neither is written again when the block is
  // left, nor once the rule is written and the block goes.
  const flying = useRef(false);
  const refused = useRef<string | undefined>(undefined);
  const done = useRef(false);
  const write = async (refocus: boolean) => {
    const body = check.trim();
    if (done.current || flying.current || disabled || body === "") return;
    const code = checkOfBody(body);
    const key = `${code}\n${message}`;
    if (key === refused.current) return;
    flying.current = true;
    setBusy(true);
    let why: string | undefined;
    try {
      why = await onAdd(code, message);
    } catch (failure) {
      console.error(failure);
      why = writeFailed();
    }
    flying.current = false;
    setBusy(false);
    if (why === undefined) {
      done.current = true;
      onDone(refocus);
    } else {
      refused.current = key;
      setError(why);
    }
  };
  const giveUp = () => {
    done.current = true;
    onDone(true);
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void write(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      giveUp();
    }
  };
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-1.5 rounded-md border bg-muted/30 p-2"
      // Focus going to something outside the block: it is left, and written if it holds a check.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) void write(false);
      }}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span className="truncate font-mono text-xs">refine</span>
        <RemoveButton
          label={t("rules.discard")}
          className="size-6 shrink-0 [&_svg]:size-3.5"
          disabled={busy}
          onClick={giveUp}
        />
      </div>
      <Field data-invalid={error ? true : undefined} className="gap-1">
        <FieldLabel htmlFor={`${id}-check`} className="text-xs text-muted-foreground">
          {t("rules.check")}
        </FieldLabel>
        <ExpressionField
          id={`${id}-check`}
          label={t("rules.check")}
          value={check}
          complete={complete}
          placeholder={placeholder}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by its button, to be typed in
          autoFocus
          readOnly={disabled || busy}
          aria-busy={busy || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onValue={(next) => {
            setCheck(next);
            setError(undefined);
          }}
          onBlur={() => undefined}
          onKeyDown={keys}
        />
      </Field>
      <Field className="gap-1">
        <FieldLabel htmlFor={`${id}-message`} className="text-xs text-muted-foreground">
          {t("rules.message")}
        </FieldLabel>
        <Input
          id={`${id}-message`}
          value={message}
          placeholder={ZOD_MESSAGE}
          disabled={disabled || busy}
          onChange={(event) => {
            setMessage(event.target.value);
            setError(undefined);
          }}
          onKeyDown={keys}
        />
      </Field>
      <FieldDescription className="text-xs">{t("rules.checkHint")}</FieldDescription>
      <FieldError id={`${id}-error`} className="text-xs">
        {error}
      </FieldError>
    </div>
  );
}

/**
 * The rules in code under `label`, then, with `onAdd`, the button `addLabel` that adds one. With
 * `onRule`, the check and the message of each rule that only checks change, and it is taken off.
 * Nothing is drawn when there is no rule and none to add.
 */
export function CodeRules({
  label,
  addLabel,
  newLabel,
  members = [],
  placeholder = "value.length > 0",
  rules = [],
  disabled,
  onRule,
  onAdd,
}: {
  label: string;
  addLabel: string;
  /** The name of the block a new rule is typed in. */
  newLabel: string;
  /** What `value` has, proposed after `value.` in a check: the fields of a schema, say. */
  members?: readonly string[];
  /** What the check of a new rule looks like. */
  placeholder?: string;
  rules?: readonly CodeRule[] | undefined;
  disabled: boolean;
  onRule?: EditRule | undefined;
  onAdd?: AddRule | undefined;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const [adding, setAdding] = useState(false);
  // The new rule written or given up with the keyboard: the focus goes back to the button, once
  // it is drawn again in the place of the field.
  const refocus = useRef(false);
  const focusBack = useCallback((button: HTMLButtonElement | null) => {
    if (!button || !refocus.current) return;
    refocus.current = false;
    button.focus();
  }, []);
  if (rules.length === 0 && !onAdd) return null;
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      {/* With only its button, the button says it: the label still names the group. */}
      <span
        id={id}
        className={cn(
          "text-xs font-medium text-muted-foreground",
          rules.length === 0 && !adding && "sr-only",
        )}
      >
        {label}
      </span>
      {rules.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {rules.map((rule, index) => (
            <Rule
              // A rule stays the rule of its place while it is changed: the focus stays in it.
              // oxlint-disable-next-line react/no-array-index-key -- two rules may share a method
              key={index}
              rule={rule}
              number={index + 1}
              members={members}
              disabled={disabled}
              onRule={onRule}
            />
          ))}
        </ul>
      )}
      {!onRule && rules.length > 0 && (
        <WritersOnly>
          <span className="text-xs text-muted-foreground">{t("rules.allInCode")}</span>
        </WritersOnly>
      )}
      {onAdd &&
        (adding ? (
          <NewRule
            label={newLabel}
            members={members}
            placeholder={placeholder}
            disabled={disabled}
            onAdd={onAdd}
            onDone={(focus) => {
              refocus.current = focus;
              setAdding(false);
            }}
          />
        ) : (
          <Button
            ref={focusBack}
            variant="outline"
            size="sm"
            className="self-start"
            disabled={disabled}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden /> {addLabel}
          </Button>
        ))}
    </div>
  );
}
