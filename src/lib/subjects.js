// Subjects are stored in English in the database; show them in Macedonian on the site.
export const SUBJECT_MK = {
  Mathematics: 'Математика',
  Physics: 'Физика',
  Chemistry: 'Хемија',
  Biology: 'Биологија',
  English: 'Англиски',
  German: 'Германски',
  Programming: 'Програмирање',
  History: 'Историја',
  Other: 'Друго',
}

export function subjectLabel(name, isMk = true) {
  if (!name) return name
  if (!isMk) return name
  return SUBJECT_MK[name] || name
}
