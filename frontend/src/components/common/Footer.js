import React from 'react';
import {
    Box, Typography, Divider, Stack, IconButton, Link, Grid, alpha
} from '@mui/material';
import {
    Facebook, Twitter, LinkedIn, GitHub, Email, Phone,
    LocationOn, Language
} from '@mui/icons-material';

// Matches TopNav's AppBar sx={{ background: ... }}
const TOPBAR_GRADIENT = 'linear-gradient(90deg, #1565c0 0%, #1976d2 100%)';
const TOPBAR_SHADOW = '0 -2px 12px rgba(21, 101, 192, 0.25)';

function Footer() {
    const companyName = localStorage.getItem('company_name') || 'CustBill';
    const currentYear = new Date().getFullYear();

    const quickLinks = [
        { label: 'Dashboard', href: '/' },
        { label: 'Customers', href: '/customers' },
        { label: 'Billing', href: '/billing' },
        { label: 'Packages', href: '/packages' },
    ];

    const supportLinks = [
        { label: 'Help Center', href: '/help' },
        { label: 'Documentation', href: '/docs' },
        { label: 'Contact Support', href: '/support' },
        { label: 'System Status', href: '/status' },
    ];

    const socialLinks = [
        { icon: <Facebook fontSize="small" />, href: 'https://facebook.com', label: 'Facebook' },
        { icon: <Twitter fontSize="small" />, href: 'https://twitter.com', label: 'Twitter' },
        { icon: <LinkedIn fontSize="small" />, href: 'https://linkedin.com', label: 'LinkedIn' },
        { icon: <GitHub fontSize="small" />, href: 'https://github.com', label: 'GitHub' },
    ];

    return (
        <Box
            component="footer"
            sx={{
                mt: 'auto',
                background: TOPBAR_GRADIENT,     // ← same gradient as TopNav
                boxShadow: TOPBAR_SHADOW,        // ← shadow points upward
                color: '#fff',
                pt: { xs: 4, md: 5 },
                pb: 2,
            }}
        >
            <Box sx={{ maxWidth: 1400, mx: 'auto', px: { xs: 2, sm: 3, md: 4 } }}>
                <Grid container spacing={{ xs: 3, md: 4 }}>
                    {/* Brand / About */}
                    <Grid item xs={12} sm={6} md={3}>
                        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5, color: '#fff' }}>
                            {companyName}
                        </Typography>
                        <Typography variant="body2" sx={{ color: alpha('#fff', 0.75), lineHeight: 1.7, mb: 2 }}>
                            Smart ISP billing and customer management system.
                            Streamline your operations, automate invoicing, and
                            keep your network running smoothly.
                        </Typography>
                        <Stack direction="row" spacing={1}>
                            {socialLinks.map((social) => (
                                <IconButton
                                    key={social.label}
                                    component="a"
                                    href={social.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={social.label}
                                    size="small"
                                    sx={{
                                        color: alpha('#fff', 0.75),
                                        border: `1px solid ${alpha('#fff', 0.2)}`,
                                        transition: 'all 0.2s ease',
                                        '&:hover': {
                                            color: '#fff',
                                            bgcolor: alpha('#fff', 0.15),
                                            borderColor: alpha('#fff', 0.5),
                                            transform: 'translateY(-2px)',
                                        },
                                    }}
                                >
                                    {social.icon}
                                </IconButton>
                            ))}
                        </Stack>
                    </Grid>

                    {/* Quick Links */}
                    <Grid item xs={6} sm={3} md={2}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#fff', textTransform: 'uppercase', letterSpacing: 1, fontSize: '0.75rem' }}>
                            Quick Links
                        </Typography>
                        <Stack spacing={0.75}>
                            {quickLinks.map((link) => (
                                <Link key={link.label} href={link.href} underline="none"
                                    sx={{ color: alpha('#fff', 0.7), fontSize: '0.85rem', transition: 'all 0.2s', '&:hover': { color: '#fff', pl: 0.5 } }}>
                                    {link.label}
                                </Link>
                            ))}
                        </Stack>
                    </Grid>

                    {/* Support */}
                    <Grid item xs={6} sm={3} md={2}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#fff', textTransform: 'uppercase', letterSpacing: 1, fontSize: '0.75rem' }}>
                            Support
                        </Typography>
                        <Stack spacing={0.75}>
                            {supportLinks.map((link) => (
                                <Link key={link.label} href={link.href} underline="none"
                                    sx={{ color: alpha('#fff', 0.7), fontSize: '0.85rem', transition: 'all 0.2s', '&:hover': { color: '#fff', pl: 0.5 } }}>
                                    {link.label}
                                </Link>
                            ))}
                        </Stack>
                    </Grid>

                    {/* Contact */}
                    <Grid item xs={12} sm={12} md={5}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#fff', textTransform: 'uppercase', letterSpacing: 1, fontSize: '0.75rem' }}>
                            Contact Us
                        </Typography>
                        <Stack spacing={1.25}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Email sx={{ fontSize: 18, color: alpha('#fff', 0.6) }} />
                                <Link href="mailto:support@custbill.com" underline="none"
                                    sx={{ color: alpha('#fff', 0.75), fontSize: '0.85rem', '&:hover': { color: '#fff' } }}>
                                    support@custbill.com
                                </Link>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Phone sx={{ fontSize: 18, color: alpha('#fff', 0.6) }} />
                                <Link href="tel:+97512345678" underline="none"
                                    sx={{ color: alpha('#fff', 0.75), fontSize: '0.85rem', '&:hover': { color: '#fff' } }}>
                                    +975 12 345 678
                                </Link>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <LocationOn sx={{ fontSize: 18, color: alpha('#fff', 0.6) }} />
                                <Typography variant="body2" sx={{ color: alpha('#fff', 0.75), fontSize: '0.85rem' }}>
                                    Thimphu, Bhutan
                                </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                <Language sx={{ fontSize: 18, color: alpha('#fff', 0.6) }} />
                                <Typography variant="body2" sx={{ color: alpha('#fff', 0.75), fontSize: '0.85rem' }}>
                                    www.custbill.com
                                </Typography>
                            </Box>
                        </Stack>
                    </Grid>
                </Grid>

                <Divider sx={{ my: 3, borderColor: alpha('#fff', 0.2) }} />

                <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, justifyContent: 'space-between', alignItems: 'center', gap: 1.5 }}>
                    <Typography variant="caption" sx={{ color: alpha('#fff', 0.6), fontSize: '0.75rem' }}>
                        © {currentYear} {companyName}. All rights reserved.
                    </Typography>
                    <Stack direction="row" spacing={2}>
                        <Link href="/privacy" underline="none" sx={{ color: alpha('#fff', 0.6), fontSize: '0.75rem', '&:hover': { color: '#fff' } }}>Privacy Policy</Link>
                        <Link href="/terms" underline="none" sx={{ color: alpha('#fff', 0.6), fontSize: '0.75rem', '&:hover': { color: '#fff' } }}>Terms of Service</Link>
                        <Link href="/cookies" underline="none" sx={{ color: alpha('#fff', 0.6), fontSize: '0.75rem', '&:hover': { color: '#fff' } }}>Cookies</Link>
                    </Stack>
                </Box>
            </Box>
        </Box>
    );
}

export default Footer;