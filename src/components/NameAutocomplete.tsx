import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { BOOK_NAMES } from "../lib/content";
import { canonicalBookName } from "../lib/game";

type NameAutocompleteProps = {
  value: string;
  takenNames: Set<string>;
  disabled?: boolean;
  onChange: (name: string) => void;
};

function nameMatches(option: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  const lower = option.toLowerCase();
  return lower.startsWith(needle) || lower.split(/\s+/).some((word) => word.startsWith(needle));
}

export function NameAutocomplete({ value, takenNames, disabled = false, onChange }: NameAutocompleteProps) {
  const listId = useId();
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const matches = useMemo(
    () => BOOK_NAMES.filter((option) => !takenNames.has(option.toLowerCase()) && nameMatches(option, query)),
    [query, takenNames],
  );

  useEffect(() => {
    if (value) setQuery(value);
  }, [value]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  function choose(option: string) {
    onChange(option);
    setQuery(option);
    setOpen(false);
  }

  function onQueryChange(next: string) {
    setQuery(next);
    setOpen(true);
    const exact = canonicalBookName(next);
    if (exact && !takenNames.has(exact.toLowerCase())) {
      onChange(exact);
      return;
    }
    if (value) onChange("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setHighlight((current) => (matches.length === 0 ? 0 : (current + 1) % matches.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setHighlight((current) => (matches.length === 0 ? 0 : (current - 1 + matches.length) % matches.length));
      return;
    }
    if (event.key === "Enter" && open && matches[highlight]) {
      event.preventDefault();
      choose(matches[highlight]);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && query.trim().length > 0;
  const activeId = showList && matches[highlight] ? `${listId}-${highlight}` : undefined;

  return (
    <div className="name-autocomplete">
      <label htmlFor="cover-name">Type in the spy name you selected from the table</label>
      <input
        id="cover-name"
        data-testid="name-input"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={activeId}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        placeholder="Type the first few letters"
        value={query}
        disabled={disabled}
        onChange={(event) => onQueryChange(event.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 120);
        }}
        onKeyDown={onKeyDown}
      />
      {showList ? (
        <ul className="name-suggestions" id={listId} role="listbox" data-testid="name-picks">
          {matches.length === 0 ? (
            <li className="name-suggestion-empty" role="status">No matching names</li>
          ) : (
            matches.map((option, index) => (
              <li key={option} role="presentation">
                <button
                  type="button"
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === highlight}
                  data-testid={`name-${option}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => choose(option)}
                >
                  {option}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
