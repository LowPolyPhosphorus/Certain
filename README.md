# Certain

A desktop email app that keeps your mail on your machine and talks straight to your mail server. No tracking, cloud sync or accounts.

## Features

- Connect any IMAP account (Gmail app passwords supported)
- Inbox, Sent, Spam, and Drafts folders, plus local Archive and Trash views
- Read, search, label, archive, and delete mail
- Write and send mail, save drafts, reply and forward
- Several accounts in one window, switch from the profile menu

## Run it

```powershell
npm install
npm run dev
```

## Build it

```powershell
npm run build:win
```

Installers land in `dist/`, or you can install from the releases page

## Where your data is stored

Everything sits in one SQLite db in `%APPDATA%\Certain`.
Passwords are encrypted with Windows credential protection.
Message HTML loads in a locked-down frame, so scripts hiding inside email cannot run.

## Why

I have emails on 3 different providers including Google, Proton, and Tuta and find it annoying that I have to swap between them all just to login to one platform or another, although Proton has a paid plan just to get IMAP, there are ways around Tuta not having any IMAP connection I plan to integrate in the future. 

## Built with

Electron, React, TS, SQLite, IMAPFlow, and Nodemailer.

## Status

Work in progress, sadly only windows support as of now and has rough edges.