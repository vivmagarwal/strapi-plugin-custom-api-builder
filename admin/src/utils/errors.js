// Turns a failed request into a list of plain messages for the user.
// The server sends validation problems as error.details.errors (see server controllers).
export function getErrorMessages(error) {
  const apiError = error?.response?.data?.error;
  const details = apiError?.details?.errors;
  if (Array.isArray(details) && details.length > 0) return details;
  if (apiError?.message) return [apiError.message];
  return [error?.message || 'Something went wrong. Please try again.'];
}
