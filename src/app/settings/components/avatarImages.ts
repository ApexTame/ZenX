export function getAvatarKey(value: string): string {
  const path = value.split(/[?#]/u, 1)[0].replace(/\\/gu, '/');
  const fileName = path.slice(path.lastIndexOf('/') + 1);
  const extension = fileName.lastIndexOf('.');
  return (extension > 0 ? fileName.slice(0, extension) : fileName).toLowerCase();
}

export function getDefaultAvatarIndex(userId: number, avatarCount: number): number {
  if (avatarCount <= 0) return -1;
  return Math.abs(Math.trunc(userId)) % avatarCount;
}
