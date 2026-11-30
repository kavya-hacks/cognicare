export const HOME = { patient: '#/p', caregiver: '#/c', doctor: '#/d', admin: '#/a' };
export const homeFor = (role) => HOME[role] || '#/';
