# Scores are synchronized through a folder the user chooses

The library of the iPad app and that of the desktop app should hold the same scores. A server of our own would need accounts and would store other people's music; iCloud's own database would leave out Windows and Linux and needs an Apple entitlement. We write the library into a folder that the user chooses and that some provider already carries between the devices. It is off until a folder is chosen.

Each device writes only its own files, one for each score, so no provider ever has two devices writing the same file. A file carries how many changes of every device it has seen. From that, a device can tell a newer version from one that was made at the same time; in the second case both are kept, the earlier one as a copy with the name of its device.

## Consequences

Changes arrive as fast as the provider carries them, not at once, and two people cannot write in one score together. The folder grows by one file for each score and device that changed it. The scores in it are not encrypted by Nex Note: whoever can read the folder can read them. Deleting for good leaves a small file behind that tells the other devices.
