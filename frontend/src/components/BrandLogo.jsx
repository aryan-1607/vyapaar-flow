export default function BrandLogo({ className = 'h-9 w-9', rounded = 'rounded-xl', alt = 'VyaparFlow' }) {
  return (
    <>
      <img
        src="/logo-light.png"
        alt={alt}
        className={`block dark:hidden object-cover ${rounded} ${className}`}
      />
      <img
        src="/logo-dark.png"
        alt={alt}
        className={`hidden dark:block object-cover ${rounded} ${className}`}
      />
    </>
  );
}
