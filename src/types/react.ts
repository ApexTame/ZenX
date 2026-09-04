export interface ReactFiber<Props extends object = object> {
  memoizedProps: Props | null;
  pendingProps: Props | null;
  elementType: unknown;
  type: unknown;
  return: ReactFiber | null;
  alternate: ReactFiber<Props> | null;
}
