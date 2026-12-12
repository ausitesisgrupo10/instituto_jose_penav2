/**
 * @archivo src/components/ComboBox.tsx
 * @descripción ComboBox accesible y buscable (input de texto + lista desplegable en Portal)
 * que reemplaza a los <select> nativos permitiendo tanto elegir de la lista como filtrar
 * escribiendo por nombre, DNI, código o etiqueta en todos los formularios del sistema.
 */

import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface ComboBoxOption {
  value: string;
  label: string;
  keywords?: string;
  disabled?: boolean;
  group?: string;
}

export interface ComboBoxProps {
  id?: string;
  name?: string;
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onValueChange?: (value: string) => void;
  options?: ComboBoxOption[];
  children?: React.ReactNode;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  containerClassName?: string;
  'aria-label'?: string;
  title?: string;
}

function normalizarTexto(txt: string): string {
  return String(txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extraerTextoNode(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extraerTextoNode).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extraerTextoNode(node.props.children);
  }
  return '';
}

function parseOptionsFromChildren(
  children: React.ReactNode,
  groupName?: string
): ComboBoxOption[] {
  const result: ComboBoxOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<any>(child)) return;

    if (child.type === React.Fragment) {
      result.push(...parseOptionsFromChildren(child.props.children, groupName));
      return;
    }

    if (typeof child.type === 'string' && child.type === 'optgroup') {
      const grp = String(child.props.label || '');
      result.push(...parseOptionsFromChildren(child.props.children, grp));
      return;
    }

    if (typeof child.type === 'string' && child.type === 'option') {
      const label = extraerTextoNode(child.props.children).replace(/\s+/g, ' ').trim();
      const rawVal = child.props.value !== undefined ? String(child.props.value) : label;
      const keywords = child.props['data-keywords']
        ? String(child.props['data-keywords'])
        : undefined;
      result.push({
        value: rawVal,
        label: label || rawVal,
        keywords,
        disabled: Boolean(child.props.disabled),
        group: groupName,
      });
    }
  });
  return result;
}

export const ComboBox: React.FC<ComboBoxProps> = ({
  id,
  name,
  value,
  defaultValue,
  onChange,
  onValueChange,
  options,
  children,
  placeholder = 'Seleccionar o escribir para buscar...',
  searchPlaceholder,
  emptyText = 'Sin coincidencias para la búsqueda',
  disabled = false,
  required = false,
  className = '',
  containerClassName,
  'aria-label': ariaLabel,
  title,
}) => {
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;

  const resolvedOptions = useMemo<ComboBoxOption[]>(() => {
    if (options && options.length > 0) return options;
    return parseOptionsFromChildren(children);
  }, [options, children]);

  const [internalValue, setInternalValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : ''
  );

  const isControlled = value !== undefined;
  const currentValue = isControlled
    ? Array.isArray(value)
      ? String(value[0] ?? '')
      : String(value ?? '')
    : internalValue;

  const selectedOption = useMemo(
    () => resolvedOptions.find((opt) => opt.value === currentValue),
    [resolvedOptions, currentValue]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const [dropdownCoords, setDropdownCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const filteredOptions = useMemo(() => {
    const qNorm = normalizarTexto(query);
    if (!qNorm) return resolvedOptions;
    const tokens = qNorm.split(/\s+/).filter(Boolean);
    return resolvedOptions.filter((opt) => {
      const target = normalizarTexto(`${opt.label} ${opt.keywords || ''} ${opt.group || ''}`);
      return tokens.every((tok) => target.includes(tok));
    });
  }, [resolvedOptions, query]);

  const updatePosition = () => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(260, openUpward ? spaceAbove : spaceBelow));
    const width = Math.min(window.innerWidth - 16, Math.max(rect.width, 210));
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

    setDropdownCoords({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left,
      width,
      maxHeight,
      openUpward,
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, filteredOptions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const idxSelected = filteredOptions.findIndex(
      (opt) => opt.value === currentValue && !opt.disabled
    );
    if (idxSelected >= 0) {
      setHighlightedIdx(idxSelected);
    } else {
      const firstEnabled = filteredOptions.findIndex((opt) => !opt.disabled);
      setHighlightedIdx(firstEnabled);
    }
  }, [isOpen, filteredOptions, currentValue]);

  // Scroll hacia la opción resaltada cuando se navega con teclado o al abrir
  useEffect(() => {
    if (!isOpen || highlightedIdx < 0 || !menuRef.current) return;
    const optEl = menuRef.current.querySelector(`[data-option-idx="${highlightedIdx}"]`);
    if (optEl instanceof HTMLElement) {
      optEl.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, highlightedIdx]);

  const emitSelection = (newVal: string) => {
    if (!isControlled) {
      setInternalValue(newVal);
    }
    if (onValueChange) {
      onValueChange(newVal);
    }
    if (onChange) {
      const syntheticEvent = {
        target: { value: newVal, name: name || '' },
        currentTarget: { value: newVal, name: name || '' },
      } as unknown as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setIsOpen(false);
    setQuery('');
  };

  const handleOpen = () => {
    if (disabled) return;
    setIsOpen(true);
    setQuery('');
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        handleOpen();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'Tab') {
      setIsOpen(false);
      setQuery('');
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      let next = highlightedIdx;
      for (let i = 0; i < filteredOptions.length; i++) {
        next = (next + 1) % filteredOptions.length;
        if (!filteredOptions[next]?.disabled) {
          setHighlightedIdx(next);
          break;
        }
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      let prev = highlightedIdx < 0 ? 0 : highlightedIdx;
      for (let i = 0; i < filteredOptions.length; i++) {
        prev = (prev - 1 + filteredOptions.length) % filteredOptions.length;
        if (!filteredOptions[prev]?.disabled) {
          setHighlightedIdx(prev);
          break;
        }
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const targetOpt =
        (highlightedIdx >= 0 ? filteredOptions[highlightedIdx] : undefined) ||
        filteredOptions.find((o) => !o.disabled);
      if (targetOpt && !targetOpt.disabled) {
        emitSelection(targetOpt.value);
      }
    }
  };

  // Determinar ancho del contenedor según clases heredadas
  const hasFixedWidth = /\b(w-(?:auto|fit|min|max|\d+|1\/\d+|2\/\d+|3\/\d+)|min-w-|max-w-)\b/.test(
    className
  );
  const hasFlex1 = /\bflex-1\b/.test(className);
  const hasFullWidth = /\bw-full\b/.test(className) || !hasFixedWidth;
  const resolvedWrapperCls =
    containerClassName ||
    `relative ${hasFlex1 ? 'flex-1 min-w-0' : ''} ${hasFullWidth ? 'w-full' : 'inline-block'}`.trim();

  // Asegurar fondo blanco si el caller no definió bg-* y espacio para el chevron
  const needsBgWhite = !/\bbg-/.test(className);
  const inputBaseClasses = className
    ? `${needsBgWhite ? 'bg-white ' : ''}${className} pr-8`
    : 'w-full px-3 py-2.5 pr-8 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500';

  const displayText = isOpen ? query : selectedOption ? selectedOption.label : '';
  const dynamicPlaceholder = isOpen
    ? searchPlaceholder ||
      (selectedOption ? `Buscar... (Actual: ${selectedOption.label})` : placeholder)
    : placeholder;

  return (
    <div ref={wrapperRef} className={resolvedWrapperCls}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentValue}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        title={title || (selectedOption ? selectedOption.label : undefined)}
        disabled={disabled}
        autoComplete="off"
        value={displayText}
        placeholder={dynamicPlaceholder}
        onFocus={() => {
          if (!isOpen && !disabled) {
            setIsOpen(true);
            setQuery('');
          }
        }}
        onClick={() => {
          if (!isOpen && !disabled) {
            setIsOpen(true);
            setQuery('');
          }
        }}
        onChange={(e) => {
          if (!isOpen) setIsOpen(true);
          setQuery(e.target.value);
        }}
        onKeyDown={handleKeyDown}
        className={`${inputBaseClasses} text-ellipsis ${
          disabled ? 'opacity-65 cursor-not-allowed bg-slate-100' : 'cursor-pointer focus:cursor-text'
        }`}
      />

      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Desplegar opciones"
        onMouseDown={(e) => {
          e.preventDefault();
          if (disabled) return;
          if (isOpen) {
            setIsOpen(false);
            setQuery('');
          } else {
            handleOpen();
          }
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-40 cursor-pointer"
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#1b2a4a]' : ''
          }`}
        />
      </button>

      {isOpen &&
        dropdownCoords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            style={{
              position: 'fixed',
              left: dropdownCoords.left,
              width: dropdownCoords.width,
              top: dropdownCoords.openUpward ? undefined : dropdownCoords.top,
              bottom: dropdownCoords.openUpward
                ? window.innerHeight - dropdownCoords.top
                : undefined,
              maxHeight: dropdownCoords.maxHeight,
            }}
            className="z-[9999] bg-white rounded-xl border border-slate-200 shadow-lg overflow-y-auto py-1 font-sans text-xs"
          >
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-2.5 text-slate-400 text-center italic">{emptyText}</div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === currentValue;
                const isHighlighted = idx === highlightedIdx;
                const prevOpt = idx > 0 ? filteredOptions[idx - 1] : null;
                const showGroupHeader = opt.group && opt.group !== prevOpt?.group;

                return (
                  <React.Fragment key={`${opt.value}::${idx}`}>
                    {showGroupHeader && (
                      <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/70">
                        {opt.group}
                      </div>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-option-idx={idx}
                      disabled={opt.disabled}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        if (!opt.disabled) {
                          emitSelection(opt.value);
                        }
                      }}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIdx(idx);
                      }}
                      className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                        opt.disabled
                          ? 'text-slate-300 cursor-not-allowed'
                          : isSelected
                            ? 'bg-blue-50 text-[#1b2a4a] font-bold cursor-pointer'
                            : isHighlighted
                              ? 'bg-slate-100 text-slate-900 cursor-pointer'
                              : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#1b2a4a] shrink-0" />}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
