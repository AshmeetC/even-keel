import Foundation

/// Reads the JSON test vectors in Tests/EvenKeelKitTests/Vectors (CONTRACTS section 7). The files are generated on
/// Windows by Tools/make_swift_vectors.py from the Python reference on synthetic intervals; never edit them by hand.
enum Vectors {

    struct LoadError: Error, CustomStringConvertible {
        let description: String
    }

    /// Reads Vectors/<name>.json from the test bundle (Package.swift copies the folder with `.copy("Vectors")`)
    /// and returns its "cases".
    static func cases(_ name: String) throws -> [[String: Any]] {
        guard let url = Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Vectors") else {
            throw LoadError(description: "Vectors/\(name).json is not in the test bundle")
        }
        let data = try Data(contentsOf: url)
        let object = try JSONSerialization.jsonObject(with: data, options: [])
        guard let top = object as? [String: Any] else {
            throw LoadError(description: "Vectors/\(name).json: top level is not an object")
        }
        guard let cases = top["cases"] as? [[String: Any]] else {
            throw LoadError(description: "Vectors/\(name).json: no \"cases\" array of objects")
        }
        return cases
    }

    /// JSON array of numbers -> [Double]. A null element becomes NaN; anything that is not an array gives [].
    static func doubles(_ input: Any?) -> [Double] {
        guard let array = input as? [Any] else { return [] }
        return array.map { double($0) ?? Double.nan }
    }

    /// A JSON number -> Double. NSNull or missing -> nil.
    static func double(_ input: Any?) -> Double? {
        guard let value = input else { return nil }
        if value is NSNull { return nil }
        // JSONSerialization may hand back NSDecimalNumber for long decimals, whose doubleValue is not always the
        // nearest Double; re-parse its exact decimal text instead.
        // VERIFY: Foundation JSONSerialization docs (number types returned on Darwin) - harmless either way.
        if let decimal = value as? NSDecimalNumber {
            return Double(decimal.stringValue) ?? decimal.doubleValue
        }
        if let number = value as? NSNumber { return number.doubleValue }
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let s = value as? String { return Double(s) }
        return nil
    }
}
