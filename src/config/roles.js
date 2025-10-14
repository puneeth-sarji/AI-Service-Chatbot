/**
 * User roles with their associated permissions
 * Each role inherits permissions from lower roles
 */
const allRoles = {
  user: [],
  agent: [
    'manageTickets',
    'viewUsers',
    'updateTickets',
    'chatWithUsers',
  ],
  admin: [
    'manageUsers',
    'manageAgents',
    'manageContent',
    'viewAnalytics',
    'manageSettings',
    'manageKnowledgeBase',
  ],
};

// Generate roles object with all permissions for each role
const roles = Object.keys(allRoles);
const roleRights = new Map();

// Build role rights map with inherited permissions
roles.forEach((role) => {
  const roleIndex = roles.indexOf(role);
  roleRights.set(
    role,
    // Get all permissions for this role and all lower roles
    roles
      .slice(0, roleIndex + 1)
      .map((r) => allRoles[r])
      .flat()
  );
});

// Add role names as constants for easier reference
const ROLES = {
  USER: 'user',
  AGENT: 'agent',
  ADMIN: 'admin',
};

/**
 * Check if a role has the required permissions
 * @param {string} role - User role
 * @param {string[]} requiredPermissions - Array of required permissions
 * @returns {boolean} - True if user has all required permissions
 */
const hasPermission = (role, requiredPermissions = []) => {
  if (!role || !roleRights.has(role)) {
    return false;
  }
  const userPermissions = roleRights.get(role);
  return requiredPermissions.every((permission) =>
    userPermissions.includes(permission)
  );
};

module.exports = {
  roles: ROLES,
  roleRights,
  hasPermission,
};
