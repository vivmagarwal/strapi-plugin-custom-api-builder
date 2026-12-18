# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

- Use GitHub's private reporting: **Security → Report a vulnerability** on
  https://github.com/vivmagarwal/strapi-plugin-custom-api-builder
- Or email the maintainer at the address in `package.json`.

Include the plugin version, the Strapi version, and the steps to reproduce. You should get a
first reply within 7 days.

## Supported versions

| Version | Strapi | Security fixes |
| ------- | ------ | -------------- |
| 2.x (latest) | 5.x | Yes |
| 1.x | 4.x | No |

## Security model

- Building, changing and deleting custom APIs needs an admin panel session and the plugin's
  admin permissions (*Read*, *Create*, *Update*, *Delete*).
- Only `GET /custom-api/<slug>` and `GET /custom-api/<slug>/filters` are public. They read
  published entries of collection types made in the project (`api::…`), and never return
  private or password fields.
