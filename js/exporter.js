import { encodeJsonWithSpacing } from "./helpers.js";

export class Exporter {
    vue = null;

    game = {};
    items = [];
    locations = [];
    regions = [];
    categories = {};
    events = [];
    manifest = {};
    status = '';

    static manifest_template = {};

    static fromApp(vue) {
        let self = new Exporter;
        self.vue = vue;

        return self;
    }

    toZip() {
        let self = this;

        const hasGameDetails = this.vue.game && this.vue.creator && this.vue.filler;
        const hasOneNonEmptyItem = this.vue.items.length > 0 && this.vue.items[0].name;

        // if they don't have at least 1 item or their game details, there's nothing to do yet
        if (!this.vue || !hasGameDetails || !hasOneNonEmptyItem) {
            return;
        }

        let filler_item_name = this.vue.filler?.split(',').map((r) => r.trim()) || [];

        // if the filler item is an array of one element, just export it as a string
        if (filler_item_name.length == 1) filler_item_name = filler_item_name[0];

        this.game = Exporter.prepGame({
            "$schema": "https://github.com/ManualForArchipelago/Manual/raw/main/schemas/Manual.game.schema.json",
            'game': this.vue.game.replace(/[^A-Za-z0-9]/g, ''),
            'creator': this.vue.creator.replace(/[^A-Za-z0-9]/g, ''),
            'filler_item_name': filler_item_name,
            'starting_items': this.vue.starting_items,
        });

        this.items = Exporter.prepItems(this.vue.items);
        this.locations = Exporter.prepLocations(this.vue.locations);
        this.regions = Exporter.prepRegions(this.vue.regions);
        this.categories = this.vue.categories;
        this.events = this.vue.events;
        this.manifest = Exporter.prepManifest(this.vue.manifest, this.game);

        let template = self.vue.apworld_template;
        let gameFormatted = self.game.game.toLowerCase().replace(/[^A-Za-z0-9]/g, '');
        let playerFormatted = self.game.creator.toLowerCase().replace(/[^A-Za-z0-9]/g, '');
        let folder_name = `manual_${gameFormatted}_${playerFormatted}`;

        let zip = new JSZip();

        for (let filename in template.fileContents) {
            zip.folder(folder_name).file(filename, template.fileContents[filename]);
        }

        zip.folder(folder_name).file('data/game.json', encodeJsonWithSpacing(this.game));
        zip.folder(folder_name).file('data/items.json', encodeJsonWithSpacing(this.items));
        zip.folder(folder_name).file('data/locations.json', encodeJsonWithSpacing(this.locations));
        zip.folder(folder_name).file('data/regions.json', encodeJsonWithSpacing(this.regions));
        zip.folder(folder_name).file('data/categories.json', encodeJsonWithSpacing(this.categories));
        zip.folder(folder_name).file('data/events.json', encodeJsonWithSpacing(this.events));
        zip.folder(folder_name).file('archipelago.json', encodeJsonWithSpacing(this.manifest));

        zip.generateAsync({
            type:"blob",
            compression: "DEFLATE",
            compressionOptions: {
                level: 9 // 1 is best speed, 9 is best compression
            }
        }).then(function(content) {
            saveAs(content, `${folder_name}.apworld`);
        });
    }

    static prepGame(before_game) {
        let after_game = {};

        for (let prop in before_game) {
            after_game[prop] = before_game[prop];
        }

        return after_game;
    }

    static prepItems(before_items) {
        let after_items = [];

        for (let before_item of [...before_items]) {
            let item = Object.assign({}, before_item);
            let classification = item['classification'];

            if (item['categories']) {
                item['category'] = item['categories']?.split(',').map((r) => r.trim()) || [];
            }
            else {
                item['category'] = [];
            }

            for (let delete_key of ['id', 'categories', 'classification', 'validation_error', 'progression', 'progression_skip_balancing', 'useful', 'filler', 'trap']) {
                delete item[delete_key];
            }

            item[classification] = true;

            after_items.push(item);
        }

        return {
            "$schema": "https://github.com/ManualForArchipelago/Manual/raw/main/schemas/Manual.items.schema.json",
            "data": after_items
        };
    }

    static prepLocations(before_locations) {
        let after_locations = [];

        for (let before_location of [...before_locations]) {
            let location = Object.assign({}, before_location);

            if (location['categories']) {
                location['category'] = location['categories']?.split(',').map((r) => r.trim()) || [];
            }
            else {
                location['category'] = [];
            }

            location['requires'] = location['requirements'] || "";

            switch (location['placement_type']) {
                case 'none':
                    if (Object.keys(location).includes('place_item')) {
                        delete location['place_item'];
                    }

                    if (Object.keys(location).includes('place_item_category')) {
                        delete location['place_item_category'];
                    }

                    break;

                case 'single_item':
                    location['place_item'] = location['placement'].split(',').map((r) => r.trim());
                    break;

                case 'category_item':
                    location['place_item_category'] = location['placement'].split(',').map((r) => r.trim());
                    break;
            }

            for (let delete_key of ['id', 'categories', 'validation_error', 'requirements', 'placement', 'placement_type', 'region_options']) {
                delete location[delete_key];
            }

            after_locations.push(location);
        }

        return {
            "$schema": "https://github.com/ManualForArchipelago/Manual/raw/main/schemas/Manual.locations.schema.json",
            "data": after_locations
        };
    }

    static prepRegions(before_regions) {
        let after_regions = {
            "$schema": "https://github.com/ManualForArchipelago/Manual/raw/main/schemas/Manual.regions.schema.json"
        };

        for (let before_region of [...before_regions]) {
            let region = Object.assign({}, before_region);
            let region_name = region['name'];

            if (region.hasOwnProperty('connects_to') && typeof(region.connects_to) == 'string' && region.connects_to.length > 0) {
                region['connects_to'] = region['connects_to']?.split(',').map((r) => r.trim()) || [];
            }
            else {
                region['connects_to'] = [];
            }

            region['requires'] = region['requirements'] || "";

            for (let delete_key of ['id', 'validation_error', 'requirements', 'name']) {
                delete region[delete_key];
            }

            after_regions[region_name] = region;
        }

        return after_regions;
    }

    static prepManifest(before_manifest, game_info) {
        let after_manifest = Exporter.manifest_template;

        for (let key in before_manifest) {
            // if the user's manifest customized a field, preserve that...
            after_manifest[key] = before_manifest[key];
        }

        // ... but always write the correct game name
        after_manifest["game"] = `Manual_${game_info.game}_${game_info.creator}`;

        return after_manifest;
    }

    static requestManifestTemplate() {
        fetch("templates/archipelago.json")
            .then((response) => { // check for successful response and return json

                // if the request fails, sub in the initial version of the template and hope it still works, but flag it as a "legacy" inclusion so it's clear it's not ideal
                if (!response.ok) return {"compatible_version": 7, "version": 7, "game": "Manual", "legacy": true};

                return response.json();
            })
            .then((data) => { // store json, even empty default
                Exporter.manifest_template = data;            
            })
            .catch((error) => { // catch error, note in console
                console.error(`Error while fetching manifest template: ${error}`);
            });
    }
}
