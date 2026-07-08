# Aiuto.live — Privacy & Data Handling

This document describes exactly what Aiuto.live does with data. The install
wizard requires you to read and accept these terms before installing.

## Where it runs
Aiuto.live runs entirely on the machine you install it on. There is no
Aiuto.live cloud service, account, or telemetry. The backend, the web UI, and
the pairing service all run locally.

## What leaves the machine
Only one thing is sent off the machine: the **text of your conversation**, sent
to the **Anthropic Claude API** to generate replies. This is required for the
assistant to work. Anthropic processes that text under their API terms
(https://www.anthropic.com/legal/commercial-terms) and, for standard API usage,
does not train models on it.

Nothing else is transmitted — no files, no telemetry, no analytics, no usage
reporting to any Aiuto.live server (there is none).

## Data scope (chosen at install time)
The wizard asks what the assistant may work with:

| Scope          | Meaning                                                        |
| -------------- | -------------------------------------------------------------- |
| `none`         | No local data. Pure chat.                                      |
| `conversation` | Only what you type into a chat. **(default, recommended)**     |
| `files`        | Files you explicitly attach in a conversation.                 |

The scope is written to `.env` as `AIUTO_DATA_SCOPE` and shown to clients.

## The knowledge folder
The install wizard sets up a drop-in folder (default `knowledge/`) where you
place files for the assistant to use as reference during a call. Those files
stay on the machine. Their text is sent to the Claude API only as part of
answering a message (the same path as your chat text), and only while the data
scope is not `none`. The folder is git-ignored so customer material is never
committed. Don't put anything in it you wouldn't want included in a reply.

## The API key
Your Anthropic API key is stored locally in `.env` with `600` permissions
(owner read/write only) and is never sent anywhere except to Anthropic as the
API credential. It is git-ignored and must never be committed.

## Phone pairing
Pairing a phone issues a bearer token held in memory by the running server. The
phone can then reach the assistant over your local network. Tokens are lost when
the server restarts (re-pair to reconnect). Pairing must be initiated from the
machine itself (a loopback request); a remote device cannot mint its own code.

## Deploying to someone else's machine
If you install Aiuto.live on a machine that isn't yours (for a client, a test
user, etc.), the person whose machine and data it is should be the one to run
the wizard and accept these terms. Do not install it to access a third party's
data without their informed consent.

## Removing everything
Delete `.env` to remove the configuration and API key. Delete the project
folder to remove the software. No data persists elsewhere.
