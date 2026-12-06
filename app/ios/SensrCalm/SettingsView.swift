import SwiftUI
import UIKit
import Contacts
import ContactsUI
import MessageUI
import SensorBioSDK

// MARK: - Someone to text

enum TrustedContact {
    static let defaultMessage = "Hi, it's me. I'm having a rough moment. Could you call or text me when you get a chance?"
}

/// Presents UIKit view controllers (contact picker, message composer) from the
/// top-most view controller. Done this way because wrapping either one in a
/// SwiftUI sheet is unreliable.
enum UIKitPresenter {
    @MainActor
    static func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let window = scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? scenes.first?.windows.first
        var top = window?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }
}

/// System contact picker. It runs outside the app, so no Contacts permission is
/// needed and the app only ever sees the one phone number the wearer taps.
@MainActor
final class ContactPickerCoordinator: NSObject, CNContactPickerDelegate {
    static let shared = ContactPickerCoordinator()
    private var onPick: ((String, String) -> Void)?

    func present(onPick: @escaping (_ name: String, _ phone: String) -> Void) {
        self.onPick = onPick
        let picker = CNContactPickerViewController()
        picker.delegate = self
        picker.displayedPropertyKeys = [CNContactPhoneNumbersKey]
        picker.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
        picker.predicateForSelectionOfProperty = NSPredicate(format: "key == 'phoneNumbers'")
        UIKitPresenter.topViewController()?.present(picker, animated: true)
    }

    func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        guard let number = contactProperty.value as? CNPhoneNumber else { return }
        let name = CNContactFormatter.string(from: contactProperty.contact, style: .fullName) ?? ""
        onPick?(name, number.stringValue)
        onPick = nil
    }

    func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        onPick = nil
    }
}

/// Opens the system message composer with the recipient and text filled in.
/// The wearer presses Send (or Cancel) themselves; the app never sends.
@MainActor
final class MessageComposer: NSObject, MFMessageComposeViewControllerDelegate {
    static let shared = MessageComposer()

    /// Returns an error message to show, or nil if the composer (or Messages) opened.
    static func present(to phone: String, body: String) -> String? {
        if MFMessageComposeViewController.canSendText() {
            let composer = MFMessageComposeViewController()
            composer.messageComposeDelegate = shared
            composer.recipients = [phone]
            composer.body = body
            guard let top = UIKitPresenter.topViewController() else {
                return "Couldn't open the message composer."
            }
            top.present(composer, animated: true)
            return nil
        }
        // No Messages on this device (or Simulator): fall back to the sms: link,
        // which also only opens a draft.
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        let encodedBody = body.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        guard let url = URL(string: "sms:\(digits)&body=\(encodedBody)") else {
            return "This device can't send text messages."
        }
        UIApplication.shared.open(url)
        return "If Messages didn't open, this device can't send text messages."
    }

    func messageComposeViewController(_ controller: MFMessageComposeViewController,
                                      didFinishWith result: MessageComposeResult) {
        controller.dismiss(animated: true)
    }
}

// MARK: - Settings

struct SettingsView: View {
    let session: SB_Session

    @State private var band = BandMonitor.shared
    @AppStorage("contact.name") private var contactName: String = ""
    @AppStorage("contact.phone") private var contactPhone: String = ""
    @AppStorage("contact.message") private var contactMessage: String = TrustedContact.defaultMessage
    @AppStorage("pacer.haptics") private var hapticsOn: Bool = true
    @AppStorage("pacer.intensity") private var intensity: Double = 60
    @AppStorage("pace.limit") private var paceLimit: Int = 150
    @AppStorage("envIsDev") private var envIsDev: Bool = false

    @State private var presentingPair = false
    @State private var isSigningOut = false
    @State private var signOutError: String? = nil
    @State private var testMessage: String? = nil
    @State private var keyForgotten = false

    var body: some View {
        Form {
            Section {
                if contactPhone.isEmpty {
                    Text("Nobody chosen yet.").foregroundStyle(.secondary)
                } else {
                    LabeledContent(contactName.isEmpty ? "Number" : contactName, value: contactPhone)
                }
                Button {
                    ContactPickerCoordinator.shared.present { name, phone in
                        contactName = name
                        contactPhone = phone
                    }
                } label: {
                    Label("Choose from Contacts", systemImage: "person.crop.circle.badge.plus")
                }
                TextField("Name", text: $contactName)
                TextField("Phone number", text: $contactPhone)
                    .keyboardType(.phonePad)
                TextField("Message", text: $contactMessage, axis: .vertical)
                    .lineLimit(2...4)
                if !contactPhone.isEmpty {
                    Button("Clear", role: .destructive) {
                        contactName = ""
                        contactPhone = ""
                    }
                }
            } header: {
                Text("Someone to text")
            } footer: {
                Text("If a Calm session doesn't settle, the result screen offers to open Messages with this text addressed to this person. You press send yourself; nothing is ever sent automatically. Stored only on this phone.")
            }

            Section {
                Toggle("Vibrate the band as a pacer", isOn: $hapticsOn)
                VStack(alignment: .leading) {
                    Text("Vibration strength: \(Int(intensity))%")
                    Slider(value: $intensity, in: 20...100, step: 10)
                }
                Button("Test: one steady buzz") {
                    Task { @MainActor in
                        let ok = await band.buzz(pulse: false, intensity: Int(intensity), seconds: 1)
                        testMessage = ok ? "Sent. Did the band buzz?" : (band.lastHapticError ?? "Not sent.")
                    }
                }
                Button("Test: two seconds of pulses") {
                    Task { @MainActor in
                        let ok = await band.buzz(pulse: true, intensity: Int(intensity), seconds: 2)
                        testMessage = ok ? "Sent. Did the band pulse?" : (band.lastHapticError ?? "Not sent.")
                    }
                }
                if let testMessage {
                    Text(testMessage).font(.footnote).foregroundStyle(.secondary)
                }
            } header: {
                Text("Pacer")
            } footer: {
                Text("Calm: one steady buzz starts each 4-second in-breath; pulses start each 6-second out-breath.")
            }

            Section("Pace") {
                Stepper(value: $paceLimit, in: 80...210, step: 5) {
                    LabeledContent("Heart-rate limit", value: "\(paceLimit) bpm")
                }
            }

            Section("Band") {
                if let device = band.pairedDevice, band.haveDevice {
                    LabeledContent("Band", value: device.name)
                    LabeledContent("Type", value: device.type.name)
                    LabeledContent("Connected", value: band.connected ? "Yes" : "No")
                    LabeledContent("Battery", value: band.battery.map { "\($0)%" } ?? "–")
                    LabeledContent("On wrist", value: band.worn.map { $0 ? "Yes" : "No" } ?? "Unknown")
                    Button("Unpair band", role: .destructive) {
                        sensorBio.removeDeviceFromPairedDevices(device.macAddress)
                    }
                } else {
                    Button {
                        presentingPair = true
                    } label: {
                        Label("Pair band", systemImage: "antenna.radiowaves.left.and.right")
                    }
                }
            }

            Section("Account") {
                LabeledContent("Signed in as", value: session.username)
                LabeledContent("Server", value: envIsDev ? "Staging" : "Production")
                LabeledContent("SDK", value: SB_SDK.version)
                LabeledContent("Coherence enabled for org", value: band.coherenceAvailable ? "Yes" : "No")
                if KeychainStore.hasSDKKey && !keyForgotten {
                    Button("Forget the saved SDK key") {
                        KeychainStore.deleteSDKKey()
                        keyForgotten = true
                    }
                }
                Button(role: .destructive) {
                    Task { await signOut() }
                } label: {
                    if isSigningOut { ProgressView() } else { Text("Sign out (also unpairs the band)") }
                }
                .disabled(isSigningOut)
                if let signOutError {
                    Text(signOutError).font(.footnote).foregroundStyle(.orange)
                }
            }
        }
        .navigationTitle("Settings")
        .sheet(isPresented: $presentingPair) { PairDeviceView() }
    }

    /// From the example app's ProfileView: unpair, then signOut().
    @MainActor
    private func signOut() async {
        isSigningOut = true
        signOutError = nil
        defer { isSigningOut = false }
        if let device = band.pairedDevice {
            sensorBio.removeDeviceFromPairedDevices(device.macAddress)
        }
        do {
            try await sensorBio.signOut()
        } catch {
            signOutError = error.localizedDescription
        }
    }
}
