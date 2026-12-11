// Capitalize the first char of a string
// Example: capitalize('uint256') → 'Uint256'
export const capitalize = str => str.charAt(0).toUpperCase() + str.slice(1);

// Lowercase the first char of a string
// Example: uncapitalize('Bytes32Set') → 'bytes32Set'
export const uncapitalize = str => str.charAt(0).toLowerCase() + str.slice(1);
