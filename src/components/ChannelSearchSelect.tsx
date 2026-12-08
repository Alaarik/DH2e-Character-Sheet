import { useState, useMemo, useRef } from 'react';

export interface DiscordChannelOption {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
  isThread?: boolean;
  parentChannelName?: string;
}

interface Props {
  channels: DiscordChannelOption[];
  value: string;
  onChange: (channelId: string) => void;
  defaultChannelId?: string | null;
  defaultLabelSuffix?: string;
  emptyLabel?: string;
  allowEmptyOption?: boolean;
  overrideSuffix?: string;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  style?: React.CSSProperties;
}

export default function ChannelSearchSelect({
  channels,
  value,
  onChange,
  defaultChannelId = null,
  defaultLabelSuffix = 'Default',
  emptyLabel = '— Select a Discord channel —',
  allowEmptyOption = false,
  overrideSuffix = '',
  disabled = false,
  placeholder = 'Search Discord channels…',
  id,
  style,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const multipleGuilds = useMemo(
    () => new Set(channels.map(c => c.guildId)).size > 1,
    [channels]
  );

  const formatChannelName = (ch: DiscordChannelOption) =>
    ch.isThread ? ch.name : `#${ch.name}`;

  const formatBase = (ch: DiscordChannelOption) =>
    multipleGuilds || ch.guildName ? `${formatChannelName(ch)} (${ch.guildName})` : formatChannelName(ch);

  const defaultObj = useMemo(
    () => (defaultChannelId ? channels.find(c => c.id === defaultChannelId) || null : null),
    [channels, defaultChannelId]
  );

  const selectedObj = useMemo(
    () => (value ? channels.find(c => c.id === value) || null : null),
    [channels, value]
  );

  const displayValue = useMemo(() => {
    if (value) {
      if (selectedObj) {
        const isDef = Boolean(defaultChannelId && selectedObj.id === defaultChannelId);
        const suffix = isDef
          ? ` — ${defaultLabelSuffix}`
          : overrideSuffix
            ? ` ${overrideSuffix}`
            : '';
        return `${formatBase(selectedObj)}${suffix}`;
      }
      return value;
    }
    if (defaultChannelId) {
      return defaultObj
        ? `${formatBase(defaultObj)} — ${defaultLabelSuffix}`
        : `${defaultLabelSuffix} Channel (${defaultChannelId})`;
    }
    return '';
  }, [value, selectedObj, defaultChannelId, defaultObj, defaultLabelSuffix, overrideSuffix, multipleGuilds]);

  const normalizedQuery = query.trim().replace(/^#+/, '').toLowerCase();

  const filteredChannels = useMemo(() => {
    const list = channels.filter(ch => {
      if (defaultChannelId && ch.id === defaultChannelId) return false;
      if (!normalizedQuery) return true;
      return (
        ch.name.toLowerCase().includes(normalizedQuery) ||
        ch.guildName.toLowerCase().includes(normalizedQuery)
      );
    });
    return list.slice(0, 150);
  }, [channels, defaultChannelId, normalizedQuery]);

  const defaultMatchesQuery = useMemo(() => {
    if (!defaultChannelId) return false;
    if (!normalizedQuery) return true;
    if (!defaultObj) return defaultLabelSuffix.toLowerCase().includes(normalizedQuery);
    return (
      defaultObj.name.toLowerCase().includes(normalizedQuery) ||
      defaultObj.guildName.toLowerCase().includes(normalizedQuery) ||
      defaultLabelSuffix.toLowerCase().includes(normalizedQuery)
    );
  }, [defaultChannelId, defaultObj, normalizedQuery, defaultLabelSuffix]);

  const handleSelect = (nextId: string) => {
    onChange(nextId);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div style={{ position: 'relative', ...style }}>
      <div style={{ position: 'relative' }}>
        <input
          ref={inputRef}
          id={id}
          type="text"
          className="input"
          disabled={disabled}
          style={{ paddingRight: (open || value || query) ? 28 : undefined, width: '100%' }}
          placeholder={displayValue || placeholder}
          value={open ? query : displayValue}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            setQuery('');
          }}
          onBlur={() => {
            setOpen(false);
            setQuery('');
          }}
          onChange={e => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery('');
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              if (defaultMatchesQuery && defaultChannelId) {
                handleSelect('');
              } else if (filteredChannels.length > 0) {
                handleSelect(filteredChannels[0].id);
              }
            }
          }}
        />
        {!disabled && (query || (value && (defaultChannelId || allowEmptyOption))) && (
          <button
            type="button"
            title={query ? 'Clear search' : defaultChannelId ? `Reset to ${defaultLabelSuffix}` : 'Clear selection'}
            onMouseDown={e => {
              e.preventDefault();
              if (query) {
                setQuery('');
              } else {
                onChange('');
                setQuery('');
                setOpen(false);
              }
            }}
            style={{
              position: 'absolute',
              right: 6,
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: '0.9rem',
              padding: '2px 5px',
              lineHeight: 1,
            }}
          >
            ×
          </button>
        )}
      </div>

      {open && !disabled && (
        <div
          onMouseDown={e => e.preventDefault()}
          style={{
            maxHeight: 210,
            overflowY: 'auto',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-primary)',
            marginTop: 4,
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
          }}
        >
          {allowEmptyOption && !defaultChannelId && !normalizedQuery && (
            <button
              type="button"
              onMouseDown={e => {
                e.preventDefault();
                handleSelect('');
              }}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 10px',
                background: !value ? 'rgba(212, 175, 55, 0.14)' : 'transparent',
                border: 'none',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                color: 'var(--text-muted)',
                fontSize: '0.78rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>{!value ? '✓ ' : ''}{emptyLabel}</span>
            </button>
          )}

          {defaultChannelId && defaultMatchesQuery && (
            <button
              type="button"
              onMouseDown={e => {
                e.preventDefault();
                handleSelect('');
              }}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                background: (!value || value === defaultChannelId) ? 'rgba(74, 222, 128, 0.14)' : 'transparent',
                border: 'none',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                color: 'var(--text-primary)',
                fontSize: '0.78rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <strong>
                {(!value || value === defaultChannelId) ? '✓ ' : ''}
                {defaultObj ? formatChannelName(defaultObj) : `Default (${defaultChannelId})`}
              </strong>
              <span style={{ fontSize: '0.7rem', color: '#4ade80', whiteSpace: 'nowrap' }}>
                {defaultObj?.guildName ? `${defaultObj.guildName} · ` : ''}{defaultLabelSuffix}
              </span>
            </button>
          )}

          {filteredChannels.map(ch => {
            const isSelected = value === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onMouseDown={e => {
                  e.preventDefault();
                  handleSelect(ch.id);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 10px',
                  background: isSelected ? 'rgba(212, 175, 55, 0.14)' : 'transparent',
                  border: 'none',
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                  color: 'var(--text-primary)',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>
                  <strong>{isSelected ? '✓ ' : ''}{formatChannelName(ch)}</strong>
                  {overrideSuffix && (
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 5 }}>
                      {overrideSuffix}
                    </span>
                  )}
                </span>
                {ch.guildName && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {ch.guildName}
                  </span>
                )}
              </button>
            );
          })}

          {!defaultMatchesQuery && filteredChannels.length === 0 && (
            <div style={{ padding: '8px 10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {channels.length === 0
                ? 'No Discord channels available.'
                : `No channels matching "${query}".`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
