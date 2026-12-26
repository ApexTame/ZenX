import { asRecord } from '~/common/objects';
import { getReactFiber, getReactRoot, visitReactFibers } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { readModuleSetting, subscribeModuleSetting, updateModuleSetting } from '~/db/moduleSettings';
import { hideElement } from '~/modules/layout/hide-elements/HideElement';

export const CustomHide = {
  data: 'custom-hide-elements-data',
  limit: 100,
  labelLimit: 60,
} as const;

type AncestorProp = 'data-testid' | 'id' | 'tag';

interface CustomHiddenSelector {
  tag: string;
  /** Host React fiber prop name/value (e.g. data-testid, id, aria-label, href, data-slot, role). */
  prop?: string;
  value?: string;
  /** Internal Kick React component owner name and/or stable internal prop (e.g. sectionName, gaEvent, testId). */
  component?: string;
  ownerProp?: string;
  ownerValue?: string;
  /** Ancestor React host prop + relative host path used only when direct/owner props are not unique. */
  ancestorProp?: AncestorProp;
  ancestorValue?: string;
  path?: string;
}

export interface CustomHiddenRule extends CustomHiddenSelector {
  id: string;
  label: string;
  enabled: boolean;
}

export interface CustomHiddenCandidate {
  element: HTMLElement;
  rule: Omit<CustomHiddenRule, 'id' | 'enabled'>;
  reactId: string;
  matchCount: number;
}

const HostPropPriority = [
  'data-testid',
  'id',
  'aria-label',
  'data-slot',
  'data-sidebar',
  'href',
  'name',
  'role',
] as const;
const OwnerPropPriority = [
  'data-testid',
  'testId',
  'sectionName',
  'gaEvent',
  'id',
  'aria-label',
  'slot',
  'name',
] as const;
const UnstableIdPattern = /^(?:radix-[0-9a-z:-]+|[:«]r[0-9a-z]+[:»])$/iu;
const LandmarkTags = new Set(['nav', 'aside', 'header', 'main', 'footer', 'form', 'section', 'body']);
const ProtectedIds = new Set(['__next', 'root', 'app', 'zenx-root']);
const IgnoredComponents = new Set([
  'Anonymous',
  'Consumer',
  'Context',
  'DismissableLayer',
  'FocusScope',
  'Fragment',
  'Memo',
  'Popper',
  'PopperAnchor',
  'PopperContent',
  'Portal',
  'Presence',
  'Primitive',
  'Provider',
  'RovingFocusGroup',
  'Slot',
  'SlotClone',
  'Slottable',
  'Suspense',
]);

function isZenxRoot(fiber: ReactFiber | null): boolean {
  let current = fiber;
  while (current?.return) current = current.return;
  const container = asRecord(current?.stateNode)?.containerInfo;
  return container instanceof Element && (container.tagName === 'ZENX-ROOT' || container.tagName === 'ZENX-CONTAINER');
}

function isZenxHost(element: Element): boolean {
  return (
    element.localName.startsWith('zenx-') ||
    (typeof element.id === 'string' && element.id.startsWith('zenx-')) ||
    Boolean(element.closest('zenx-root, zenx-container'))
  );
}

export function isZenxOwnedElement(element: Element): boolean {
  return isZenxHost(element) || isZenxRoot(getReactFiber(element));
}

function readNonEmptyString(record: Record<string, unknown> | null, key: string): string | undefined {
  const raw = record?.[key];
  return typeof raw === 'string' && raw ? raw : undefined;
}

function readStableProp(props: Record<string, unknown> | null, key: string): string | null {
  const raw = props?.[key];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  if (key === 'id' && UnstableIdPattern.test(value)) return null;
  if (key === 'href' && (!value.startsWith('/') || value.length <= 1)) return null;
  return value;
}

function matchesProp(props: Record<string, unknown> | null, key: string, expected: string | undefined): boolean {
  const raw = props?.[key];
  return typeof raw === 'string' && raw.trim() === expected;
}

function readTypeName(type: unknown): string | null {
  if (typeof type === 'function') {
    const displayName = Reflect.get(type, 'displayName');
    return (typeof displayName === 'string' && displayName.trim()) || type.name.trim() || null;
  }
  const record = asRecord(type);
  if (!record) return null;
  if (typeof record.displayName === 'string' && record.displayName.trim()) return record.displayName.trim();
  return readTypeName(record.render) ?? readTypeName(record.type);
}

function getComponentName(fiber: ReactFiber): string | null {
  if (typeof fiber.type === 'string') return null;
  const name = readTypeName(fiber.type) ?? readTypeName(fiber.elementType);
  if (!name || name.length < 3 || IgnoredComponents.has(name) || /^Primitive\./u.test(name)) return null;
  return name;
}

function canHideElement(element: HTMLElement): boolean {
  if (!element.isConnected || isZenxHost(element)) return false;
  if (
    element.localName === 'html' ||
    element.localName === 'body' ||
    (typeof element.id === 'string' && ProtectedIds.has(element.id))
  )
    return false;
  const zenxRoot = element.ownerDocument.getElementById('zenx-root');
  return !zenxRoot || !element.contains(zenxRoot);
}

function getPickableHostFiber(element: Element): ReactFiber | null {
  if (!(element instanceof HTMLElement) || !canHideElement(element)) return null;
  const fiber = getReactFiber(element);
  return fiber && typeof fiber.type === 'string' && fiber.stateNode === element && !isZenxRoot(fiber) ? fiber : null;
}

export function resolvePickableElement(raw: Element | null): HTMLElement | null {
  for (let current = raw; current; current = current.parentElement) {
    if (!(current instanceof HTMLElement)) continue;
    const fiber = getPickableHostFiber(current);
    if (!fiber) continue;
    const props = asRecord(fiber.memoizedProps);
    if (!readStableProp(props, 'data-testid') && !readStableProp(props, 'id')) {
      const interactive = current.closest('button, a');
      if (interactive instanceof HTMLElement && interactive !== current && getPickableHostFiber(interactive)) {
        return interactive;
      }
    }
    return current;
  }
  return null;
}

export function getPickableParentElement(element: HTMLElement): HTMLElement | null {
  let current = element.parentElement;
  while (current) {
    if (getPickableHostFiber(current)) return current;
    current = current.parentElement;
  }
  return null;
}

function getKickTagIndex(element: HTMLElement): number {
  const parent = element.parentElement;
  if (!parent) return 0;
  let index = 0;
  for (let child = parent.firstElementChild; child; child = child.nextElementSibling) {
    if (child === element) return index;
    if (child instanceof HTMLElement && child.localName === element.localName && !isZenxOwnedElement(child)) index += 1;
  }
  return index;
}

function findParentHostFiber(fiber: ReactFiber): ReactFiber | null {
  let current = fiber.return;
  while (current) {
    if (typeof current.type === 'string' && current.stateNode instanceof HTMLElement) return current;
    current = current.return;
  }
  return null;
}

// The nearest parent host bounds the components that directly own this host.
function readDirectOwner(hostFiber: ReactFiber): Pick<CustomHiddenSelector, 'component' | 'ownerProp' | 'ownerValue'> {
  let component: string | undefined;
  let ownerProp: string | undefined;
  let ownerValue: string | undefined;

  for (let current = hostFiber.return; current && typeof current.type !== 'string'; current = current.return) {
    component ??= getComponentName(current) ?? undefined;
    if (!ownerProp && current.memoizedProps) {
      const props = asRecord(current.memoizedProps);
      for (const key of OwnerPropPriority) {
        const value = readStableProp(props, key);
        if (value) {
          ownerProp = key;
          ownerValue = value;
          break;
        }
      }
    }
    if (component && ownerProp) break;
  }
  return { component, ownerProp, ownerValue };
}

function matchesDirectOwner(
  hostFiber: ReactFiber,
  component?: string,
  ownerProp?: string,
  ownerValue?: string,
): boolean {
  let matchedComponent = !component;
  let matchedProp = !ownerProp;

  for (let current = hostFiber.return; current && typeof current.type !== 'string'; current = current.return) {
    if (!matchedComponent && getComponentName(current) === component) matchedComponent = true;
    if (!matchedProp && ownerProp && matchesProp(asRecord(current.memoizedProps), ownerProp, ownerValue)) {
      matchedProp = true;
    }
    if (matchedComponent && matchedProp) return true;
  }
  return matchedComponent && matchedProp;
}

function matchesAncestorPath(
  fiber: ReactFiber,
  ancestorProp: AncestorProp,
  ancestorValue: string,
  path: string,
): boolean {
  let current: ReactFiber | null = fiber;
  const steps = path ? path.split('>') : [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const [tag, rawIndex] = steps[i].split(':');
    const index = Number(rawIndex);
    if (!current || current.type !== tag || !(current.stateNode instanceof HTMLElement)) return false;
    if (getKickTagIndex(current.stateNode) !== index) return false;
    current = findParentHostFiber(current);
  }
  if (!current || typeof current.type !== 'string') return false;
  if (ancestorProp === 'tag') return current.type === ancestorValue;
  return matchesProp(asRecord(current.memoizedProps), ancestorProp, ancestorValue);
}

function matchesCustomHiddenRule(
  rule: CustomHiddenSelector,
  props: Record<string, unknown>,
  fiber: ReactFiber,
): boolean {
  if (fiber.type !== rule.tag) return false;
  if (rule.prop && !matchesProp(props, rule.prop, rule.value)) return false;
  if (
    (rule.component || rule.ownerProp) &&
    !matchesDirectOwner(fiber, rule.component, rule.ownerProp, rule.ownerValue)
  ) {
    return false;
  }
  if (rule.ancestorProp && rule.ancestorValue) {
    return matchesAncestorPath(fiber, rule.ancestorProp, rule.ancestorValue, rule.path ?? '');
  }
  return Boolean(rule.prop || rule.component || rule.ownerProp);
}

export function formatReactIdentifier(rule: CustomHiddenSelector): string {
  const parts: string[] = [];
  if (rule.component) parts.push(rule.component);
  if (rule.ownerProp && rule.ownerValue) parts.push(`${rule.ownerProp}="${rule.ownerValue}"`);
  if (rule.prop && rule.value) parts.push(`${rule.prop}="${rule.value}"`);
  if (rule.ancestorProp && rule.ancestorValue) {
    const anchor =
      rule.ancestorProp === 'id'
        ? `#${rule.ancestorValue}`
        : rule.ancestorProp === 'data-testid'
          ? `[data-testid="${rule.ancestorValue}"]`
          : rule.ancestorValue;
    const steps = rule.path
      ? rule.path
          .split('>')
          .map((step) => {
            const [tag, index] = step.split(':');
            return Number(index) > 0 ? `${tag}[${Number(index) + 1}]` : tag;
          })
          .join(' > ')
      : '';
    parts.push(steps ? `${anchor} > ${steps}` : anchor);
  }
  return parts.join(' · ') || `<${rule.tag}>`;
}

export function collectKickHostFibers(pageDocument: Document = document): ReactFiber[] {
  const root = getReactRoot(pageDocument);
  if (!root) return [];
  const hosts: ReactFiber[] = [];
  visitReactFibers(root, (fiber) => {
    if (typeof fiber.type === 'string' && fiber.memoizedProps && fiber.stateNode instanceof HTMLElement) {
      hosts.push(fiber);
    }
  });
  return hosts;
}

function countRuleMatches(hosts: readonly ReactFiber[], rule: CustomHiddenSelector, target: HTMLElement): number {
  let includesTarget = false;
  let count = 0;
  for (const fiber of hosts) {
    const props = asRecord(fiber.memoizedProps);
    const element = fiber.stateNode;
    if (!props || !(element instanceof HTMLElement) || !matchesCustomHiddenRule(rule, props, fiber)) continue;
    if (!canHideElement(element)) continue;
    count += 1;
    if (element === target) includesTarget = true;
  }
  return includesTarget ? count : 0;
}

function findAncestorScoping(
  fiber: ReactFiber,
): Array<{ ancestorProp: AncestorProp; ancestorValue: string; path: string }> {
  const scopes: Array<{ ancestorProp: AncestorProp; ancestorValue: string; path: string }> = [];
  const steps: string[] = [];
  let current: ReactFiber | null = fiber;

  for (let depth = 0; depth < 14 && current; depth += 1) {
    if (typeof current.type !== 'string' || !(current.stateNode instanceof HTMLElement)) break;
    steps.unshift(`${current.type}:${getKickTagIndex(current.stateNode)}`);
    const parent = findParentHostFiber(current);
    if (!parent || typeof parent.type !== 'string') break;
    const props = asRecord(parent.memoizedProps);
    const testId = readStableProp(props, 'data-testid');
    const id = readStableProp(props, 'id');
    if (testId) scopes.push({ ancestorProp: 'data-testid', ancestorValue: testId, path: steps.join('>') });
    else if (id) scopes.push({ ancestorProp: 'id', ancestorValue: id, path: steps.join('>') });
    else if (LandmarkTags.has(parent.type))
      scopes.push({ ancestorProp: 'tag', ancestorValue: parent.type, path: steps.join('>') });
    current = parent;
  }
  return scopes;
}

function buildLabel(element: HTMLElement, props: Record<string, unknown>, rule: CustomHiddenSelector): string {
  const direct = readStableProp(props, 'aria-label') ?? readStableProp(props, 'title');
  if (direct && direct.length <= 48) return direct;
  const text = (element.textContent ?? '').replace(/\s+/gu, ' ').trim();
  if (text && text.length <= 36) return text;
  const token = rule.value ?? rule.ownerValue ?? rule.component ?? rule.ancestorValue;
  if (token) {
    return token
      .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
      .replace(/[-_./:]+/gu, ' ')
      .trim()
      .replace(/\b\w/gu, (char) => char.toUpperCase())
      .slice(0, 48);
  }
  return `<${element.localName}>`;
}

export function extractCustomHiddenCandidate(
  element: HTMLElement,
  hosts: readonly ReactFiber[],
): CustomHiddenCandidate | null {
  // React's property on the DOM node may still point at the previous alternate.
  const fiber = hosts.find((host) => host.stateNode === element);
  const props = asRecord(fiber?.memoizedProps);
  if (!fiber || typeof fiber.type !== 'string' || !props || !canHideElement(element) || isZenxRoot(fiber)) return null;

  const tag = fiber.type;
  let prop: string | undefined;
  let value: string | undefined;
  for (const key of HostPropPriority) {
    if (key === 'href' && tag !== 'a') continue;
    const found = readStableProp(props, key);
    if (found) {
      prop = key;
      value = found;
      break;
    }
  }

  const makeCandidate = (selector: CustomHiddenSelector, matchCount: number): CustomHiddenCandidate => {
    const rule = { ...selector, label: buildLabel(element, props, selector) };
    return { element, rule, reactId: formatReactIdentifier(rule), matchCount };
  };

  const direct = { tag, prop, value };
  let bestSelector: CustomHiddenSelector = direct;
  let bestCount = prop ? countRuleMatches(hosts, direct, element) : 0;
  if (bestCount === 1) return makeCandidate(bestSelector, bestCount);

  const owned = { ...direct, ...readDirectOwner(fiber) };
  if (owned.component || owned.ownerProp) {
    const count = countRuleMatches(hosts, owned, element);
    if (count && (!bestCount || count < bestCount)) {
      bestSelector = owned;
      bestCount = count;
    }
    if (bestCount === 1) return makeCandidate(bestSelector, bestCount);
  }

  // Scope by the nearest stable ancestor when the direct selectors are ambiguous.
  for (const scope of findAncestorScoping(fiber)) {
    const scoped = { ...owned, ...scope };
    const count = countRuleMatches(hosts, scoped, element);
    if (!count || (bestCount && count >= bestCount)) continue;
    bestSelector = scoped;
    bestCount = count;
    if (bestCount === 1) break;
  }

  return bestCount ? makeCandidate(bestSelector, bestCount) : null;
}

export function getRuleSignature(rule: CustomHiddenSelector): string {
  return JSON.stringify([
    rule.tag,
    rule.prop ?? '',
    rule.value ?? '',
    rule.component ?? '',
    rule.ownerProp ?? '',
    rule.ownerValue ?? '',
    rule.ancestorProp ?? '',
    rule.ancestorValue ?? '',
    rule.path ?? '',
  ]);
}

export function parseCustomHiddenRules(value: unknown): CustomHiddenRule[] {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();
  const rules: CustomHiddenRule[] = [];

  for (const item of value) {
    if (rules.length >= CustomHide.limit) break;
    const entry = asRecord(item);
    const id = readNonEmptyString(entry, 'id');
    const tag = readNonEmptyString(entry, 'tag');
    if (!entry || !id || !tag || seenIds.has(id)) continue;
    const prop = readNonEmptyString(entry, 'prop');
    const propValue = readNonEmptyString(entry, 'value');
    const component = readNonEmptyString(entry, 'component');
    const ownerProp = readNonEmptyString(entry, 'ownerProp');
    const ownerValue = readNonEmptyString(entry, 'ownerValue');
    const ancestorProp: AncestorProp | undefined =
      entry.ancestorProp === 'data-testid' || entry.ancestorProp === 'id' || entry.ancestorProp === 'tag'
        ? entry.ancestorProp
        : undefined;
    const ancestorValue = readNonEmptyString(entry, 'ancestorValue');
    const path = readNonEmptyString(entry, 'path');
    if (!(prop && propValue) && !component && !(ownerProp && ownerValue) && !(ancestorProp && ancestorValue)) continue;

    const rule: CustomHiddenRule = {
      id,
      label: typeof entry.label === 'string' ? entry.label.trim().slice(0, CustomHide.labelLimit) : '',
      enabled: entry.enabled !== false,
      tag,
      ...(prop && propValue ? { prop, value: propValue } : {}),
      ...(component ? { component } : {}),
      ...(ownerProp && ownerValue ? { ownerProp, ownerValue } : {}),
      ...(ancestorProp && ancestorValue ? { ancestorProp, ancestorValue, ...(path ? { path } : {}) } : {}),
    };
    if (!rule.label) rule.label = formatReactIdentifier(rule);
    const sig = getRuleSignature(rule);
    if (seenSignatures.has(sig)) continue;
    seenIds.add(rule.id);
    seenSignatures.add(sig);
    rules.push(rule);
  }
  return rules;
}

function updateCustomHiddenRules(update: (rules: CustomHiddenRule[]) => CustomHiddenRule[]): Promise<void> {
  return updateModuleSetting(CustomHide.data, (value) => JSON.stringify(update(parseCustomHiddenRules(value))));
}

export function addCustomHiddenRule(rule: CustomHiddenCandidate['rule']): Promise<void> {
  const signature = getRuleSignature(rule);
  const id = crypto.randomUUID();
  return updateCustomHiddenRules((rules) => {
    const existing = rules.find((entry) => getRuleSignature(entry) === signature);
    if (existing) return rules.map((entry) => (entry === existing ? { ...entry, enabled: true } : entry));
    if (rules.length >= CustomHide.limit) throw new Error('Hidden element limit reached.');
    return [{ id, enabled: true, ...rule }, ...rules];
  });
}

export function toggleCustomHiddenRule(id: string, enabled: boolean): Promise<void> {
  return updateCustomHiddenRules((rules) => rules.map((rule) => (rule.id === id ? { ...rule, enabled } : rule)));
}

export function renameCustomHiddenRule(id: string, label: string): Promise<void> {
  const trimmed = label.trim().slice(0, CustomHide.labelLimit);
  if (!trimmed) return Promise.resolve();
  return updateCustomHiddenRules((rules) => rules.map((rule) => (rule.id === id ? { ...rule, label: trimmed } : rule)));
}

export function removeCustomHiddenRule(id: string): Promise<void> {
  return updateCustomHiddenRules((rules) => rules.filter((rule) => rule.id !== id));
}

export function startCustomHiddenElements(): () => void {
  let stopWatcher: (() => void) | null = null;
  const sync = (value: unknown): void => {
    stopWatcher?.();
    const rulesByTag = new Map<string, CustomHiddenRule[]>();
    for (const rule of parseCustomHiddenRules(value)) {
      if (!rule.enabled) continue;
      const list = rulesByTag.get(rule.tag);
      if (list) list.push(rule);
      else rulesByTag.set(rule.tag, [rule]);
    }
    stopWatcher = rulesByTag.size
      ? hideElement(
          (props, fiber) => {
            const rules = typeof fiber.type === 'string' ? rulesByTag.get(fiber.type) : undefined;
            return Boolean(
              rules &&
              fiber.stateNode instanceof HTMLElement &&
              rules.some((rule) => matchesCustomHiddenRule(rule, props, fiber)) &&
              canHideElement(fiber.stateNode),
            );
          },
          { tag: [...rulesByTag.keys()] },
        )
      : null;
  };

  const unsubscribe = subscribeModuleSetting(CustomHide.data, sync);
  sync(readModuleSetting(CustomHide.data));
  return (): void => {
    unsubscribe();
    stopWatcher?.();
  };
}
