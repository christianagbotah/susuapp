const configuration = () => {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
    throw new Error('Production requires an explicit JWT_SECRET of at least 32 characters');
  }
  return {
    port: parseInt(process.env.PORT || '4000', 10),
    jwtSecret: secret || 'isusu-pro-dev-secret-change-in-production',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  };
};
export default configuration;
