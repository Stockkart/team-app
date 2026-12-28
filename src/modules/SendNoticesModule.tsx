/**
 * Send notices (team-app-manager R10): the shop's notices, newest first, each with how many read
 * it; one notice shows its text and who read it, and can be withdrawn after a confirm. "New
 * notice" writes a title and text, marks it important if needed, and sends it to everyone or to
 * chosen employees, the web's own rules (`/hr/notices`, SEND_NOTICES).
 *
 * Views in one route: the list, one notice, the new notice form.
 */
import {
  NOTICE_MAX_BODY,
  NOTICE_MAX_TITLE,
  type NoticeRecipientResponse,
  type NoticeResponse,
} from '@stockkart/attendance-protocol';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Chip,
  DangerButton,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  Screen,
  SkeletonList,
  StatusCard,
} from '../components';
import { kolkataDate, parseInstant } from '../history/kolkataDates';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { FilterChips } from '../team/FilterChips';
import { teamErrorText } from '../team/teamErrors';
import { useTheme } from '../theme';

export interface SendNoticesModuleProps extends ShellScreenProps {
  onBack: () => void;
}

function dateOf(iso: string): string {
  const ms = parseInstant(iso);
  return ms == null ? iso : displayDate(kolkataDate(ms));
}

type View_ = { kind: 'list' } | { kind: 'one'; id: string } | { kind: 'new' };

export function SendNoticesModule({ deps, shell, onBack }: SendNoticesModuleProps) {
  const { tokens } = useTheme();
  const [items, setItems] = useState<NoticeResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<View_>({ kind: 'list' });
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const answer = await deps.account.teamNotices(0);
      if (live.current) {
        setItems(answer.items);
        setError(null);
      }
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
        setItems((current) => current ?? []);
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  if (view.kind === 'new') {
    return (
      <NewNotice
        deps={deps}
        shell={shell}
        onBack={() => setView({ kind: 'list' })}
        onSent={() => {
          setView({ kind: 'list' });
          setNotice(t('teamNotices.sent'));
          void load();
        }}
      />
    );
  }
  if (view.kind === 'one') {
    return (
      <OneNotice
        deps={deps}
        shell={shell}
        id={view.id}
        onBack={() => {
          setView({ kind: 'list' });
          void load();
        }}
      />
    );
  }

  return (
    <Screen
      title={t('teamModule.notices')}
      scroll
      onBack={onBack}
      backTestID="send-notices-back"
      testID="screen-send-notices"
      footer={
        <PrimaryButton
          label={t('teamNotices.new')}
          onPress={() => setView({ kind: 'new' })}
          testID="send-notices-new"
        />
      }
    >
      {notice ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={notice} tone="success" testID="send-notices-notice" />
        </View>
      ) : null}
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="send-notices-error" />
        </View>
      ) : null}
      {items === null ? <SkeletonList rows={3} testID="send-notices-loading" /> : null}
      {items && items.length === 0 && !error ? (
        <EmptyState sentence={t('teamNotices.none')} testID="send-notices-empty" />
      ) : null}
      {items && items.length > 0 ? (
        <ListCard testID="send-notices-list">
          {items.map((n, i) => (
            <ListRow
              key={n.id}
              label={n.title}
              line={[
                dateOf(n.createdAt),
                n.status === 'WITHDRAWN'
                  ? t('teamNotices.withdrawn')
                  : t('teamNotices.readCount', {
                      read: String(n.readCount),
                      total: String(n.recipientCount),
                    }),
              ].join(' · ')}
              trailing={
                n.important ? <Chip label={t('notices.important')} tone="warning" /> : undefined
              }
              onPress={() => setView({ kind: 'one', id: n.id })}
              last={i === items.length - 1}
              testID={`sent-notice-${n.id}`}
            />
          ))}
        </ListCard>
      ) : null}
    </Screen>
  );
}

function OneNotice({
  deps,
  shell,
  id,
  onBack,
}: ShellScreenProps & { id: string; onBack: () => void }) {
  const { tokens } = useTheme();
  const [n, setN] = useState<NoticeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    deps.account.teamNotice(id).then(setN, (e: unknown) => setError(teamErrorText(e, shell)));
  }, [deps.account, id, shell]);

  const withdraw = useCallback(async () => {
    try {
      setN(await deps.account.teamWithdrawNotice(id));
    } catch (e) {
      setError(teamErrorText(e, shell));
    }
  }, [deps.account, id, shell]);

  const recipients = n?.recipients ?? [];
  return (
    <Screen
      title={t('teamNotices.one')}
      scroll
      onBack={onBack}
      backTestID="sent-notice-back"
      testID="screen-sent-notice"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="sent-notice-error" />
        </View>
      ) : null}
      {n === null && !error ? <SkeletonList rows={3} testID="sent-notice-loading" /> : null}
      {n ? (
        <>
          <AppText variant="heading" accessibilityRole="header" testID="sent-notice-title">
            {n.title}
          </AppText>
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginVertical: tokens.space.xs }}
          >
            {n.status === 'WITHDRAWN'
              ? t('teamNotices.withdrawn')
              : t('teamNotices.readCount', {
                  read: String(n.readCount),
                  total: String(n.recipientCount),
                })}
          </AppText>
          <AppText
            variant="body"
            style={{ marginBottom: tokens.space.lg }}
            testID="sent-notice-body"
          >
            {n.body}
          </AppText>
          {recipients.length > 0 ? (
            <ListCard testID="sent-notice-recipients">
              {recipients.map((r, i) => (
                <ListRow
                  key={r.employeeId}
                  label={r.name ?? r.code ?? r.employeeId}
                  trailing={
                    <Chip
                      label={r.read ? t('teamNotices.read') : t('teamNotices.notRead')}
                      tone={r.read ? 'success' : 'neutral'}
                    />
                  }
                  last={i === recipients.length - 1}
                />
              ))}
            </ListCard>
          ) : null}
          {n.status === 'ACTIVE' ? (
            <View style={{ marginTop: tokens.space.lg }}>
              <DangerButton
                label={t('teamNotices.withdraw')}
                question={t('teamNotices.withdrawQuestion')}
                explanation={t('teamNotices.withdrawExplanation')}
                cancelLabel={t('common.cancel')}
                onConfirm={() => void withdraw()}
                testID="sent-notice-withdraw"
              />
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

type Audience = 'EVERYONE' | 'CHOSEN';

function NewNotice({
  deps,
  shell,
  onBack,
  onSent,
}: ShellScreenProps & { onBack: () => void; onSent: () => void }) {
  const { tokens } = useTheme();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [important, setImportant] = useState(false);
  const [audience, setAudience] = useState<Audience>('EVERYONE');
  const [people, setPeople] = useState<NoticeRecipientResponse[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (audience !== 'CHOSEN' || people !== null) {
      return;
    }
    deps.account
      .teamNoticeRecipients()
      .then(setPeople, (e: unknown) => setError(teamErrorText(e, shell)));
  }, [audience, deps.account, people, shell]);

  const send = useCallback(async () => {
    if (busy) {
      return;
    }
    if (!title.trim() || !body.trim()) {
      setError(t('teamNotices.needText'));
      return;
    }
    if (audience === 'CHOSEN' && chosen.length === 0) {
      setError(t('teamNotices.needPeople'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deps.account.teamSendNotice({
        title: title.trim(),
        body: body.trim(),
        important,
        audience,
        ...(audience === 'CHOSEN' ? { employeeIds: chosen } : {}),
      });
      onSent();
    } catch (e) {
      setBusy(false);
      setError(teamErrorText(e, shell));
    }
  }, [audience, body, busy, chosen, deps.account, important, onSent, shell, title]);

  return (
    <Screen
      title={t('teamNotices.new')}
      scroll
      onBack={onBack}
      backTestID="new-notice-back"
      testID="screen-new-notice"
      footer={
        <PrimaryButton
          label={t('teamNotices.send')}
          onPress={() => void send()}
          loading={busy}
          testID="new-notice-send"
        />
      }
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="new-notice-error" />
        </View>
      ) : null}
      <FormField
        label={t('teamNotices.title')}
        value={title}
        onChangeText={setTitle}
        maxLength={NOTICE_MAX_TITLE}
        testID="new-notice-title"
      />
      <FormField
        label={t('teamNotices.body')}
        value={body}
        onChangeText={setBody}
        maxLength={NOTICE_MAX_BODY}
        testID="new-notice-body"
      />
      <ListCard>
        <ListRow
          label={t('notices.important')}
          line={t('teamNotices.importantLine')}
          trailing={
            important ? <Chip label={t('team.selected')} tone="success" icon="check" /> : undefined
          }
          onPress={() => setImportant(!important)}
          last
          testID="new-notice-important"
        />
      </ListCard>
      <View style={{ marginTop: tokens.space.lg }}>
        <FilterChips
          options={[
            { key: 'EVERYONE' as const, label: t('teamNotices.everyone') },
            { key: 'CHOSEN' as const, label: t('teamNotices.chosen') },
          ]}
          selected={audience}
          onSelect={setAudience}
          testID="new-notice-audience"
        />
      </View>
      {audience === 'CHOSEN' && people === null ? (
        <SkeletonList rows={3} testID="new-notice-people-loading" />
      ) : null}
      {audience === 'CHOSEN' && people ? (
        <ListCard testID="new-notice-people">
          {people.map((p, i) => {
            const on = chosen.includes(p.employeeId);
            return (
              <ListRow
                key={p.employeeId}
                label={p.name ?? p.code ?? p.employeeId}
                line={p.designation ?? undefined}
                trailing={
                  on ? <Chip label={t('team.selected')} tone="success" icon="check" /> : undefined
                }
                onPress={() =>
                  setChosen(
                    on ? chosen.filter((x) => x !== p.employeeId) : [...chosen, p.employeeId],
                  )
                }
                last={i === people.length - 1}
                testID={`new-notice-person-${p.employeeId}`}
              />
            );
          })}
        </ListCard>
      ) : null}
    </Screen>
  );
}
